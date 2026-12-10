import type { CaSequenceDetailDto } from "../../lib/academic-mgmt";

export function PendingSequenceSubmissions({
  sequence,
  refreshing,
  refreshDisabled,
  onRefresh,
}: {
  sequence: CaSequenceDetailDto;
  refreshing: boolean;
  refreshDisabled: boolean;
  onRefresh: () => void;
}) {
  const pending = sequence.pending_submissions;
  const byClass = new Map<string, typeof pending>();
  for (const row of pending) {
    const rows = byClass.get(row.class_id) ?? [];
    rows.push(row);
    byClass.set(row.class_id, rows);
  }

  return (
    <details className="mb-4 rounded-xl border border-slate-200 bg-white px-4 py-3">
      <summary className="cursor-pointer text-sm font-semibold text-slate-900">
        Pending submissions ({pending.length})
      </summary>
      <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-slate-600">
          Based on marks available on this device. Sync to see the latest teacher scores.
        </p>
        <button
          type="button"
          className="cursor-pointer rounded-lg border border-slate-200 px-3 py-1.5 text-sm font-semibold disabled:opacity-60"
          onClick={onRefresh}
          disabled={refreshing || refreshDisabled}
        >
          {refreshing ? "Refreshing…" : "Refresh list"}
        </button>
      </div>
      {pending.length === 0 ? (
        <p className="mt-3 text-sm text-slate-600">No pending marks for this sequence.</p>
      ) : (
        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          {sequence.classes.map((classroom) => {
            const rows = byClass.get(classroom.id);
            if (!rows) return null;
            return (
              <section key={classroom.id} className="rounded-lg border border-slate-200 p-3">
                <h2 className="text-sm font-semibold text-slate-900">{classroom.name}</h2>
                <ul className="mt-1 divide-y divide-slate-100 text-sm">
                  {rows.sort((a, b) => a.subject_name.localeCompare(b.subject_name)).map((row) => (
                    <li key={row.subject_id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                      <div>
                        <p className="font-medium text-slate-900">{row.subject_name}</p>
                        <p className="text-xs text-slate-600">{row.teacher_name?.trim() || "No teacher assigned"}</p>
                      </div>
                      <span className="text-xs font-medium text-amber-800">
                        {row.recorded_count === 0
                          ? "No marks entered"
                          : `${row.recorded_count}/${row.expected_count} marks entered`}
                      </span>
                    </li>
                  ))}
                </ul>
              </section>
            );
          })}
        </div>
      )}
    </details>
  );
}
