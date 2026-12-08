import { jest } from '@jest/globals'
import Database from 'better-sqlite3'
import { ipcMain } from 'electron'
import { createSchema } from '../../main/db/schema'
import { createRepositories, type Repositories } from '../../main/db/repositories'

jest.unstable_mockModule('../../main/auth', () => ({
  getSession: () => ({ schoolId: 'school-1', role: 'admin' }),
}))

const { registerAcademicMgmtIpc } = await import('../../main/ipc/academic-mgmt')

describe('desktop marks entry for late-added sequence subjects', () => {
  const stamp = '2026-09-22T09:00:00Z'
  const sequence = { name: 'Sequence 1', term_id: 'term-1' }
  const target = { ...sequence, class_id: 'form-1', subject_id: 'science' }
  const handlers = new Map<string, (_event: undefined, input?: unknown) => unknown>()
  const call = (channel: string, input?: unknown) => handlers.get(channel)!(undefined, input)
  let db: Database.Database
  let repos: Repositories
  let originalId: string

  beforeEach(() => {
    db = new Database(':memory:')
    createSchema(db)
    repos = createRepositories(db)
    db.prepare('INSERT INTO schools (id, name, email, created_at, updated_at) VALUES (?, ?, ?, ?, ?)')
      .run('school-1', 'Test School', 'test@example.com', stamp, stamp)
    for (const id of ['form-1', 'form-2']) {
      db.prepare('INSERT INTO classes (id, name, school_id, created_at, updated_at) VALUES (?, ?, ?, ?, ?)')
        .run(id, id, 'school-1', stamp, stamp)
    }
    for (const [id, classId] of [['student-1', 'form-1'], ['student-2', 'form-1'], ['other', 'form-2']]) {
      db.prepare('INSERT INTO students (id, name, school_id, class_id, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)')
        .run(id, id, 'school-1', classId, stamp, stamp)
    }
    const addSubject = db.prepare('INSERT INTO subjects (id, name, school_id, class_id, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)')
    addSubject.run('maths', 'Mathematics', 'school-1', 'form-1', stamp, stamp)
    const sheet = repos.ca.create({
      school_id: 'school-1', class_id: 'form-1', subject_id: 'maths', ...sequence,
      academic_year_id: 'year-1', max_score: 30, weight_percent: 65, assessment_date: '2026-09-22',
    })
    originalId = sheet.id
    for (const studentId of ['student-1', 'student-2']) {
      repos.ca.upsertScore({ assessment_id: originalId, student_id: studentId, score: 19 })
    }
    // This class already has a sequence; the science assignment arrives later.
    addSubject.run('science', 'Science', 'school-1', 'form-1', stamp, stamp)
    handlers.clear()
    jest.spyOn(ipcMain, 'handle').mockImplementation((channel, listener) => {
      handlers.set(channel, (_event, data) => listener(undefined as never, data))
    })
    registerAcademicMgmtIpc(repos)
  })

  afterEach(() => {
    jest.restoreAllMocks()
    db.close()
  })

  it('lists an uncreated sheet, shows blank marks and includes the subject in progress', () => {
    expect(call('ca:list-sequences')).toMatchObject({
      ok: true, data: [{ status: 'active', expected_slots: 4, scored_slots: 2, sheet_count: 1 }],
    })
    expect(call('ca:get-sequence', sequence)).toMatchObject({
      ok: true, data: { status: 'active', sheets: expect.arrayContaining([
        expect.objectContaining({ subject_id: 'science', id: null, max_score: 30 }),
      ]) },
    })
    expect(call('ca:get-sequence-scores', target)).toMatchObject({
      ok: true, data: { max_score: 30, read_only: false, students: [{ score: null }, { score: null }] },
    })
    expect(repos.ca.findBySchool('school-1')).toHaveLength(1)
  })

  it('creates exactly one sheet on first save and preserves existing marks', () => {
    const save = (student_id: string, score: number) =>
      call('ca:save-sequence-scores', { ...target, scores: [{ student_id, score }] })
    expect(save('student-1', 0)).toEqual({ ok: true, data: { saved: 1 } })
    const sheet = repos.ca.findBySchool('school-1').find((row) => row.subject_id === 'science')!
    expect(sheet).toMatchObject({ ...target, academic_year_id: 'year-1', max_score: 30, weight_percent: 65, assessment_date: '2026-09-22' })
    expect(save('student-2', 25)).toMatchObject({ ok: true })
    expect(repos.ca.findBySchool('school-1')).toHaveLength(2)
    expect(repos.ca.findScores(sheet.id)).toEqual(expect.arrayContaining([
      expect.objectContaining({ student_id: 'student-1', score: 0 }),
      expect.objectContaining({ student_id: 'student-2', score: 25 }),
    ]))
    expect(repos.ca.findScores(originalId).map((row) => row.score)).toEqual([19, 19])
    expect(call('ca:list-sequences')).toMatchObject({
      ok: true, data: [{ status: 'complete', expected_slots: 4, scored_slots: 4 }],
    })
  })

  it('rejects out-of-class or invalid marks and rolls back the sheet and outbox on failure', () => {
    expect(call('ca:save-sequence-scores', { ...target, scores: [{ student_id: 'other', score: 15 }] })).toMatchObject({ ok: false })
    expect(call('ca:save-sequence-scores', { ...target, scores: [{ student_id: 'student-1', score: 31 }] })).toMatchObject({ ok: false })
    const queued = db.prepare('SELECT COUNT(*) AS n FROM sync_queue')
    const before = queued.get()
    db.exec(`CREATE TRIGGER fail_score BEFORE INSERT ON ca_scores BEGIN SELECT RAISE(ABORT, 'simulated failure'); END`)
    expect(call('ca:save-sequence-scores', { ...target, scores: [{ student_id: 'student-1', score: 15 }] })).toMatchObject({ ok: false })
    expect(repos.ca.findBySchool('school-1')).toHaveLength(1)
    expect(queued.get()).toEqual(before)
  })

  it.each(['published', 'locked'] as const)('protects %s results', (status) => {
    jest.spyOn(repos.results, 'findByClassTerm').mockReturnValue({ status } as ReturnType<typeof repos.results.findByClassTerm>)
    expect(call('ca:get-sequence-scores', { ...target, subject_id: 'maths' })).toMatchObject({ ok: true, data: { read_only: true } })
    for (const subject_id of ['science', 'maths']) {
      expect(call('ca:save-sequence-scores', { ...target, subject_id, scores: [{ student_id: 'student-1', score: 20 }] }))
        .toMatchObject({ ok: false, error: expect.stringMatching(/published or locked/) })
    }
    expect(repos.ca.findBySchool('school-1')).toHaveLength(1)
  })
})
