import { jest } from '@jest/globals'
import Database from 'better-sqlite3'
import { ipcMain } from 'electron'
import { createRepositories, type Repositories } from '../../main/db/repositories'
import { createSchema } from '../../main/db/schema'

jest.unstable_mockModule('../../main/auth', () => ({
  getSession: () => ({ schoolId: 'school-1', role: 'admin' }),
}))

const { registerStudentMgmtIpc } = await import('../../main/ipc/student-mgmt')

describe('optional guardian phone in desktop enrollment', () => {
  const studentInput = { name: 'Test Student', class_id: 'form-1', admission_year: 2026 }
  const stamp = '2026-09-22T09:00:00Z'
  const handlers = new Map<string, (input: unknown) => unknown>()
  const call = (channel: string, input: unknown) => handlers.get(channel)!(input)
  let db: Database.Database
  let repos: Repositories

  beforeEach(() => {
    db = new Database(':memory:')
    createSchema(db)
    repos = createRepositories(db)
    db.prepare('INSERT INTO schools (id, name, email, created_at, updated_at) VALUES (?, ?, ?, ?, ?)')
      .run('school-1', 'Test School', 'test@example.com', stamp, stamp)
    db.prepare('INSERT INTO academic_levels (id, school_id, name, category, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)')
      .run('level-1', 'school-1', 'Form 1', 'lower', stamp, stamp)
    db.prepare('INSERT INTO classes (id, name, school_id, academic_level_id, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)')
      .run('form-1', 'Form 1', 'school-1', 'level-1', stamp, stamp)
    handlers.clear()
    jest.spyOn(ipcMain, 'handle').mockImplementation((channel, listener) => {
      handlers.set(channel, (input) => listener(undefined as never, input))
    })
    registerStudentMgmtIpc(repos)
  })

  afterEach(() => {
    jest.restoreAllMocks()
    db.close()
  })

  it.each([undefined, null, '', '   '])('adds a student with guardian phone %p', (guardian_phone) => {
    expect(call('students:mgmt-create', { ...studentInput, guardian_phone })).toMatchObject({
      ok: true, data: { guardian_phone: null },
    })
    expect(repos.students.findByClassId('form-1')).toMatchObject([{ guardian_phone: null }])
  })

  it('creates and approves an admission without a guardian phone', () => {
    const result = call('admissions:create', {
      full_name: 'New Applicant', preferred_class_id: 'form-1', guardian_phone: ' ',
    }) as { ok: boolean; data: { id: string } }
    expect(result).toMatchObject({ ok: true, data: { guardian_phone: null } })
    expect(call('admissions:approve', { id: result.data.id })).toMatchObject({ ok: true })
    expect(repos.students.findByClassId('form-1')).toMatchObject([
      { name: 'New Applicant', guardian_phone: null },
    ])
  })

  it('continues to reject malformed numbers and normalizes valid ones in both flows', () => {
    for (const [channel, input] of [
      ['students:mgmt-create', studentInput],
      ['admissions:create', { full_name: 'New Applicant' }],
    ] as const) {
      expect(call(channel, { ...input, guardian_phone: '123' })).toMatchObject({
        ok: false, error: expect.stringContaining('Invalid guardian phone'),
      })
      expect(call(channel, { ...input, guardian_phone: '+237 670 00 00 01' })).toMatchObject({
        ok: true, data: { guardian_phone: '670000001' },
      })
    }
  })

  it('allows profile edits while the guardian phone remains blank', () => {
    const result = call('students:mgmt-create', studentInput) as { ok: boolean; data: { id: string } }
    expect(result.ok).toBe(true)
    expect(call('students:mgmt-update', {
      id: result.data.id, name: 'Updated Student', guardian_phone: null,
    })).toMatchObject({ ok: true, data: { name: 'Updated Student', guardian_phone: null } })
  })
})
