import { createHash } from 'node:crypto'
import type { Repositories } from '../../db/repositories'
import type { CaAssessment, CaScore, Subject } from '../../db/types'

/**
 * Collapse duplicate persisted sheets for the same named sequence and subject.
 * Keep the earliest sheet as the metadata source, but retain each student's
 * most recently updated score across every matching sheet.
 */
export function mergeDuplicateSequenceSheets<T extends CaAssessment & { scores: CaScore[] }>(
  sheets: T[]
): T[] {
  const groups = new Map<string, T[]>()
  for (const sheet of sheets) {
    const key = JSON.stringify([
      sheet.subject_id,
      sheet.name.trim().toLowerCase().replace(/\\s+/g, ' '),
    ])
    const group = groups.get(key) ?? []
    group.push(sheet)
    groups.set(key, group)
  }

  return [...groups.values()].map((group) => {
    const ordered = group.slice().sort((a, b) =>
      a.created_at.localeCompare(b.created_at) || a.id.localeCompare(b.id)
    )
    const latestByStudent = new Map<string, CaScore>()
    for (const sheet of group) {
      for (const score of sheet.scores) {
        const previous = latestByStudent.get(score.student_id)
        const scoreTime = Date.parse(score.updated_at ?? score.created_at ?? '') || 0
        const previousTime = previous
          ? Date.parse(previous.updated_at ?? previous.created_at ?? '') || 0
          : -1
        if (!previous || scoreTime > previousTime ||
          (scoreTime === previousTime && score.id.localeCompare(previous.id) > 0)) {
          latestByStudent.set(score.student_id, score)
        }
      }
    }
    return { ...ordered[0], scores: [...latestByStudent.values()] }
  })
}

export type SequenceMarksTarget = {
  name: string
  term_id: string
  class_id: string
  subject_id: string
}

type ScoreInput = { student_id: string; score: number | null }

export function sequenceClassIsReadOnly(
  repos: Repositories, classId: string, termId: string | null
): boolean {
  const status = repos.results.findByClassTerm(classId, termId)?.status
  return status === 'published' || status === 'locked'
}

/** A subject may belong to the sequence before its marks sheet is materialized. */
export function missingSequenceSubjects(
  repos: Repositories, sheets: CaAssessment[], classId: string, termId: string | null,
  assigned?: Subject[]
) {
  if (!termId || sequenceClassIsReadOnly(repos, classId, termId)) return []
  const existing = new Set(sheets.map((sheet) => sheet.subject_id))
  return (assigned ?? repos.subjects.findByClassId(classId)).filter((subject) => !existing.has(subject.id))
}

export function sequenceSheetTemplate(sheets: CaAssessment[]): CaAssessment {
  // Prefer an original sheet even if a desk's clock dated a late sheet earlier.
  const original = sheets.filter((sheet) => !/^[a-f0-9]{8}-[a-f0-9]{4}-5/i.test(sheet.id))
  return (original.length ? original : sheets).reduce((first, sheet) =>
    sheet.created_at < first.created_at ||
    (sheet.created_at === first.created_at && sheet.id < first.id) ? sheet : first
  )
}

/** Desks that share the sequence's original class sheet also share the late sheet ID. */
function lateSheetId(templateId: string, subjectId: string): string {
  const namespace = Buffer.from('ac50b783244b5c5bab1cfe927afa0001', 'hex')
  const bytes = createHash('sha1').update(namespace)
    .update(JSON.stringify([templateId, subjectId])).digest()
  bytes[6] = (bytes[6] & 0x0f) | 0x50
  bytes[8] = (bytes[8] & 0x3f) | 0x80
  const hex = bytes.subarray(0, 16).toString('hex')
  return [hex.slice(0, 8), hex.slice(8, 12), hex.slice(12, 16), hex.slice(16, 20), hex.slice(20)].join('-')
}

function resolveTarget(repos: Repositories, schoolId: string, target: SequenceMarksTarget) {
  const { name, term_id, class_id, subject_id } = target
  if (!name?.trim() || !term_id || !class_id || !subject_id) {
    throw new Error('Select a sequence, class and subject.')
  }

  const sheets = repos.ca.findSequenceSheets(schoolId, name, term_id)
    .filter((sheet) => sheet.class_id === class_id)
  if (!sheets.length) throw new Error('This class is not part of the sequence.')

  const subjectSheets = sheets.filter((sheet) => sheet.subject_id === subject_id)
  const assessment = mergeDuplicateSequenceSheets(
    subjectSheets.map((sheet) => ({ ...sheet, scores: repos.ca.findScores(sheet.id) }))
  )[0] ?? undefined
  const readOnly = sequenceClassIsReadOnly(repos, class_id, term_id)
  const assigned = repos.subjects.findByClassId(class_id).find((subject) => subject.id === subject_id)
  if (!assigned) throw new Error('This subject is not assigned to the selected class.')
  if (!assessment && readOnly) throw new Error('Results for this class are published or locked.')
  return { assessment, template: sequenceSheetTemplate(sheets), assigned, readOnly }
}

function activeStudents(repos: Repositories, classId: string) {
  return repos.students.findByClassId(classId).filter((student) => student.status === 'active')
}

export type PendingSequenceSubmission = {
  class_id: string
  subject_id: string
  subject_name: string
  teacher_name: string | null
  recorded_count: number
  expected_count: number
}

export function sequenceTeacherName(repos: Repositories, classId: string, subjectId: string) {
  const staffId = repos.staff.findStaffIdForClassSubject(classId, subjectId)
  return staffId ? repos.staff.findById(staffId)?.full_name ?? null : null
}

export function loadSequenceMarks(repos: Repositories, schoolId: string, target: SequenceMarksTarget) {
  const { assessment, template, assigned, readOnly } = resolveTarget(repos, schoolId, target)
  const byStudent = new Map(
    (assessment?.scores ?? []).map((row) => [row.student_id, row.score])
  )
  return {
    read_only: readOnly,
    max_score: (assessment ?? template).max_score,
    subject_name: assigned.name,
    teacher_name: sequenceTeacherName(repos, target.class_id, target.subject_id),
    students: activeStudents(repos, target.class_id).map((student) => ({
      id: student.id,
      name: student.name,
      student_code: student.student_code,
      score: byStudent.get(student.id) ?? null,
    })),
  }
}

export function saveSequenceMarks(
  repos: Repositories, schoolId: string, target: SequenceMarksTarget, scores: ScoreInput[]
) {
  return repos.ca.getDb().transaction(() => {
    const { assessment, template, readOnly } = resolveTarget(repos, schoolId, target)
    if (readOnly) throw new Error('Results for this class are published or locked.')
    const max = (assessment ?? template).max_score
    const roster = new Set(activeStudents(repos, target.class_id).map((student) => student.id))
    const seen = new Set<string>()
    if (!Array.isArray(scores)) throw new Error('Marks must be a list.')
    for (const row of scores) {
      if (!row || !roster.has(row.student_id) || seen.has(row.student_id)) {
        throw new Error('The list contains a duplicate student or a student outside this class.')
      }
      seen.add(row.student_id)
      if (row.score !== null && (!Number.isFinite(row.score) || row.score < 0 || row.score > max)) {
        throw new Error(`Marks must be between 0 and ${max}.`)
      }
    }
    // Do not create a sheet for an empty submission. On legacy sheets null clears a mark.
    const rows = assessment ? scores : scores.filter((row) => row.score !== null)
    if (!rows.length) return { saved: 0 }
    const sheet = assessment ?? repos.ca.create({
      id: lateSheetId(template.id, target.subject_id),
      school_id: schoolId,
      name: template.name,
      class_id: target.class_id,
      subject_id: target.subject_id,
      term_id: template.term_id,
      academic_year_id: template.academic_year_id,
      max_score: template.max_score,
      weight_percent: template.weight_percent,
      assessment_date: template.assessment_date,
    })
    for (const row of rows) repos.ca.upsertScore({ assessment_id: sheet.id, ...row })
    return { saved: rows.length }
  }).immediate()
}
