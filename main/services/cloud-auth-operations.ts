import { randomUUID } from 'node:crypto'

type Scope = { schoolId: string; userId: string }
type Operation = Scope & { result: Promise<string | null> }
const operations = new Map<string, Operation>()
const running = new Set<string>()
const RESULT_TTL_MS = 5 * 60_000

/** Reserve one operation per school/account. Only its outcome is retained, never credentials. */
export function reserveCloudAuthOperation(scope: Scope, email: string) {
  const key = JSON.stringify([scope.schoolId, email.trim().toLowerCase()])
  if (running.has(key)) return null
  running.add(key)
  const id = randomUUID()

  return {
    cancel() { running.delete(key) },
    start(run: () => Promise<string | null>): string {
      // Start off the save IPC path; the renderer can show local success immediately.
      const result = new Promise<void>((resolve) => { setImmediate(resolve) })
        .then(run)
        .catch(() => 'Saved locally, but the cloud login update could not be confirmed.')
        .finally(() => {
          running.delete(key)
          const timer = setTimeout(() => operations.delete(id), RESULT_TTL_MS)
          timer.unref()
        })
      operations.set(id, { ...scope, result })
      return id
    },
  }
}

export function getCloudAuthOperation(scope: Scope, id: string) {
  const operation = operations.get(id)
  if (!operation || operation.schoolId !== scope.schoolId || operation.userId !== scope.userId) return null
  return operation.result
}
