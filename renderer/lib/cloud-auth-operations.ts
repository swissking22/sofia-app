/** Observe the outcome without holding up the local save. */
export async function waitForCloudLogin(id: string): Promise<string | null> {
  try {
    const res = (await window.ipc.invoke('cloud-auth:operation-result', id)) as
      | { ok: true; data: { warning: string | null } }
      | { ok: false; error: string }
    if (res.ok) return res.data.warning
  } catch {
    // The local change is already committed even if status IPC is unavailable.
  }
  return 'Saved locally, but the cloud login update could not be confirmed.'
}
