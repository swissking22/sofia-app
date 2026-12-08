import { jest } from '@jest/globals'
import Database from 'better-sqlite3'
import { ipcMain } from 'electron'
import { createSchema } from '../../main/db/schema'
import { createRepositories, type Repositories } from '../../main/db/repositories'
import { setImmediate as nextTick } from 'node:timers/promises'

let actor = { userId: 'actor', schoolId: 'school-1', role: 'admin' }
const hashPassword = jest.fn(async (_password: string) => 'fixture-hash')
const scheduleTeacherReadySync = jest.fn()
jest.unstable_mockModule('../../main/auth', () => ({ getSession: () => actor, hashPassword }))
jest.unstable_mockModule('../../main/sync/auto-sync', () => ({ scheduleTeacherReadySync }))

const { registerSystemAdminIpc } = await import('../../main/ipc/system-admin')
const { registerStaffMgmtIpc } = await import('../../main/ipc/staff-mgmt')

type SaveResponse = { ok: true; cloud_operation_id: string } | { ok: false; error: string }
const channel = 'cloud-auth:operation-result'
const handlers = new Map<string, (input: unknown) => Promise<unknown>>()

const invoke = (name: string, data: unknown) => handlers.get(name)!(data)

describe('Sofia Desktop login updates', () => {
  let db: Database.Database
  let repos: Repositories
  let resolveFetch: (response: Response) => void
  const originalFetch = globalThis.fetch

  beforeEach(() => {
    actor = { userId: 'actor', schoolId: 'school-1', role: 'admin' }
    process.env.SUPABASE_URL = 'https://example.supabase.co'
    process.env.SUPABASE_ANON_KEY = 'placeholder'
    globalThis.fetch = jest.fn<typeof fetch>(() => new Promise<Response>((resolve) => { resolveFetch = resolve }))
    db = new Database(':memory:')
    createSchema(db)
    repos = createRepositories(db)
    db.exec(`INSERT INTO schools(id, name, email, created_at, updated_at)
      VALUES ('school-1', 'Fixture school', 'admin@example.invalid', '2026-12-08', '2026-12-08');`)
    // Since v1.0.10, admin permissions require an actual Desktop user record.
    db.exec(`INSERT INTO users(id, school_id, email, password_hash, role, created_at, updated_at)
      VALUES ('actor', 'school-1', 'owner@example.invalid', 'fixture', 'admin', '2026-12-08', '2026-12-08');`)
    db.exec(`INSERT INTO staff(id, school_id, full_name, staff_type, status, created_at, updated_at)
      VALUES ('staff-1', 'school-1', 'Fixture Teacher', 'teaching', 'active', '2026-12-08', '2026-12-08');`)
    handlers.clear()
    jest.spyOn(ipcMain, 'handle').mockImplementation((name, listener) => {
      handlers.set(name, async (data) => listener(undefined as never, data))
    })
    registerSystemAdminIpc(repos)
    registerStaffMgmtIpc(repos)
  })

  afterEach(() => {
    db.close()
    globalThis.fetch = originalFetch
    delete process.env.SUPABASE_URL
    delete process.env.SUPABASE_ANON_KEY
    jest.restoreAllMocks()
  })

  it('returns a local staff save and creates membership without waiting for cloud', async () => {
    const result = await invoke('staff-mgmt:update', { id: 'staff-1', email: 'teacher@example.invalid' }) as SaveResponse
    if (!result.ok) throw new Error(result.error)
    expect(repos.staff.findById('staff-1')).toMatchObject({ email: 'teacher@example.invalid', status: 'active' })
    expect(repos.users.findByEmail('teacher@example.invalid')?.staff_id).toBe('staff-1')
    expect(globalThis.fetch).not.toHaveBeenCalled()
    const pending = invoke(channel, result.cloud_operation_id)
    await nextTick()
    expect(globalThis.fetch).toHaveBeenCalledTimes(1)
    resolveFetch(Response.json({ ok: true, data: { id: 'cloud-id' } }))
    expect(await pending).toEqual({ ok: true, data: { warning: null } })
  })

  it('does not reseed or requeue the permissions catalog on a routine teacher edit', async () => {
    const setup = await invoke('staff-mgmt:update', { id: 'staff-1', email: 'teacher@example.invalid' }) as SaveResponse
    if (!setup.ok) throw new Error(setup.error)
    await nextTick()
    resolveFetch(Response.json({ ok: true, data: { id: 'cloud-id' } }))
    await invoke(channel, setup.cloud_operation_id)
    const ensure = jest.spyOn(repos.roles, 'ensureDefaults')
    const result = await invoke('staff-mgmt:update', {
      id: 'staff-1', email: 'teacher@example.invalid', full_name: 'Updated Teacher',
    }) as SaveResponse
    if (!result.ok) throw new Error(result.error)
    await nextTick()
    expect(ensure).not.toHaveBeenCalled()
    resolveFetch(Response.json({ ok: true, data: { id: 'cloud-id' } }))
    await invoke(channel, result.cloud_operation_id)
  })

  it('resets locally once, rejects concurrent resets, and reports the delayed cloud failure', async () => {
    db.exec(`INSERT INTO users(id, school_id, email, password_hash, role, created_at, updated_at)
      VALUES ('user-1', 'school-1', 'secretary@example.invalid', 'old', 'secretary', '2026-12-08', '2026-12-08');`)
    const before = hashPassword.mock.calls.length
    const payload = { id: 'user-1', password: 'Fixture@Password123' }
    const result = await invoke('system-admin:users-reset-password', payload) as SaveResponse
    if (!result.ok) throw new Error(result.error)
    expect(hashPassword.mock.calls.length - before).toBe(1)
    expect(repos.users.findById('user-1')).toMatchObject({ password_hash: 'fixture-hash', must_change_password: 1 })
    expect(await invoke('system-admin:users-reset-password', payload)).toMatchObject({ ok: false, error: expect.stringContaining('already running') })

    const prior = actor
    actor = { ...actor, userId: 'different-actor' }
    expect(await invoke(channel, result.cloud_operation_id)).toMatchObject({ ok: false })
    actor = prior

    const pending = invoke(channel, result.cloud_operation_id)
    await nextTick()
    resolveFetch(Response.json({ ok: false, error: 'Cloud unavailable' }, { status: 503 }))
    expect(await pending).toMatchObject({ ok: true, data: { warning: expect.stringMatching(/saved locally.*cloud/i) } })
    expect(repos.users.findById('user-1')).toMatchObject({ password_hash: 'fixture-hash' })
    const outbox = db.prepare("SELECT payload FROM sync_queue WHERE table_name = 'users' AND record_id = 'user-1'").all()
    expect(JSON.stringify(outbox)).not.toMatch(/Fixture@Password123|fixture-hash/)
  })
})
