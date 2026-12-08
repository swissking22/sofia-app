import { createHash } from 'node:crypto'
import type { Repositories } from '../../db/repositories'
import type { CaAssessment } from '../../db/types'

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
  repos: Repositories, sheets: CaAssessment[], classId: string, termId: string | null
) {
  if (!termId || sequenceClassIsReadOnly(repos, classId, termId)) return []
  const existing = new Set(sheets.map((sheet) => sheet.subject_id))
  return repos.subjects.findByClassId(classId).filter((subject) => !existing.has(subject.id))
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

  const assessment = sheets.find((sheet) => sheet.subject_id === subject_id)
  const readOnly = sequenceClassIsReadOnly(repos, class_id, term_id)
  const assigned = repos.subjects.findByClassId(class_id).find((subject) => subject.id === subject_id)
  if (!assessment && (!assigned || readOnly)) {
    throw new Error(readOnly ? 'Results for this class are published or locked.' :
      'This subject is not assigned to the selected class.')
  }
  return { assessment, template: sequenceSheetTemplate(sheets), assigned, readOnly }
}

function activeStudents(repos: Repositories, classId: string) {
  return repos.students.findByClassId(classId).filter((student) => student.status === 'active')
}

export function loadSequenceMarks(repos: Repositories, schoolId: string, target: SequenceMarksTarget) {
  const { assessment, template, assigned, readOnly } = resolveTarget(repos, schoolId, target)
  const byStudent = new Map(
    (assessment ? repos.ca.findScores(assessment.id) : []).map((row) => [row.student_id, row.score])
  )
  const staffId = repos.staff.findStaffIdForClassSubject(target.class_id, target.subject_id)
  return {
    read_only: readOnly,
    max_score: (assessment ?? template).max_score,
    subject_name: assigned?.name ?? repos.subjects.findById(target.subject_id)?.name ?? null,
    teacher_name: staffId ? repos.staff.findById(staffId)?.full_name ?? null : null,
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
