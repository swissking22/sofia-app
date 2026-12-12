import React from "react";
import { useRouter } from "next/router";
import { AppShell } from "../../../../components/layout/AppShell";
import { OfficialReportCard } from "../../../../components/report-cards/OfficialReportCard";
import { ReportCardStyles } from "../../../../components/report-cards/ReportCardStyles";
import { fetchReportCard } from "../../../../lib/academic-mgmt";
import {
  normalizeReportCardPayload,
  type ReportCardPayload,
} from "../../../../lib/report-card";

type PrintableCard = {
  id: string;
  payload: ReportCardPayload;
  generatedAt: string | null;
};

export default function ReportCardsPrintPage() {
  const router = useRouter();
  const idsParam = typeof router.query.ids === "string" ? router.query.ids : "";
  const ids = React.useMemo(
    () => Array.from(new Set(idsParam.split(",").map((id) => id.trim()).filter(Boolean))),
    [idsParam],
  );
  const [cards, setCards] = React.useState<PrintableCard[]>([]);
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState("");

  React.useEffect(() => {
    if (!router.isReady) return;
    if (!ids.length) {
      setError("No report cards were selected for printing.");
      setLoading(false);
      return;
    }
    let cancelled = false;
    void (async () => {
      setLoading(true);
      setError("");
      const results = await Promise.all(ids.map((id) => fetchReportCard(id)));
      if (cancelled) return;
      const failed = results.find((result) => !result.ok);
      if (failed && !failed.ok) {
        setError(failed.error);
        setLoading(false);
        return;
      }
      const loaded = results.flatMap((result, index) =>
        result.ok && result.data.payload
          ? [{
              id: ids[index],
              payload: normalizeReportCardPayload(result.data.payload),
              generatedAt: result.data.generated_at,
            }]
          : [],
      );
      if (loaded.length !== ids.length) {
        setError("One or more report cards could not be loaded. Please return to the list and try again.");
        setLoading(false);
        return;
      }
      setCards(loaded);
      setLoading(false);
    })();
    return () => { cancelled = true; };
  }, [router.isReady, ids]);

  return (
    <AppShell
      title="Print report cards"
      breadcrumb={["Academic Management", "Report Cards", "Mass print"]}
      heading="Print report cards"
      subtitle={`${cards.length || ids.length} report card(s) — one A4 page per student.`}
    >
      {error ? (
        <div className="mb-4 rounded-xl border border-red-100 bg-red-50 px-4 py-3 text-sm text-red-600 print:hidden">
          {error}
        </div>
      ) : null}
      <div className="mb-4 flex flex-wrap gap-3 print:hidden">
        <button
          type="button"
          disabled={loading || !!error || cards.length === 0}
          onClick={() => window.print()}
          className="cursor-pointer rounded-xl bg-(--sofia-primary) px-5 py-2.5 text-sm font-semibold text-white disabled:cursor-not-allowed disabled:opacity-50"
        >
          Print all report cards ({cards.length})
        </button>
        <button
          type="button"
          onClick={() => void router.back()}
          className="rounded-xl border border-slate-200 bg-white px-5 py-2.5 text-sm font-semibold text-slate-700"
        >
          Back to report cards
        </button>
      </div>
      {loading ? (
        <p className="text-sm text-slate-500 print:hidden">Preparing report cards…</p>
      ) : cards.length ? (
        <div className="rc-bulk-print">
          {cards.map((card) => (
            <section className="rc-print-page bg-white px-4 py-4 shadow-sm print:px-0 print:py-0 print:shadow-none" key={card.id}>
              <OfficialReportCard payload={card.payload} generatedAt={card.generatedAt} />
            </section>
          ))}
        </div>
      ) : null}
      <ReportCardStyles />
    </AppShell>
  );
}
