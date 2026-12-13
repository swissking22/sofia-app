import React from "react";
import { useRouter } from "next/router";
import { AppShell } from "../../../../components/layout/AppShell";
import { OfficialReportCard } from "../../../../components/report-cards/OfficialReportCard";
import { ReportCardStyles } from "../../../../components/report-cards/ReportCardStyles";
import { fetchReportCard, fetchReportCards } from "../../../../lib/academic-mgmt";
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
  const classId =
    typeof router.query.class_id === "string" ? router.query.class_id : "";
  const termId =
    typeof router.query.term_id === "string" ? router.query.term_id : "";
  const [cards, setCards] = React.useState<PrintableCard[]>([]);
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState("");

  React.useEffect(() => {
    if (!router.isReady) return;
    let cancelled = false;
    void (async () => {
      setLoading(true);
      setError("");
      const list = await fetchReportCards({
        class_id: classId || undefined,
        term_id: termId || null,
      });
      if (cancelled) return;
      if (!list.ok) {
        setError(list.error);
        setLoading(false);
        return;
      }
      const generated = list.data.filter(
        (card) => card.status === "generated" && (!termId || card.term_id === termId),
      );
      if (!generated.length) {
        setCards([]);
        setError(
          "There are no generated report cards for the selected filters.",
        );
        setLoading(false);
        return;
      }
      const results: Awaited<ReturnType<typeof fetchReportCard>>[] = [];
      for (let offset = 0; offset < generated.length; offset += 20) {
        const batch = await Promise.all(
          generated
            .slice(offset, offset + 20)
            .map((card) => fetchReportCard(card.id)),
        );
        results.push(...batch);
        if (cancelled) return;
      }
      const failed = results.find((result) => !result.ok);
      if (failed && !failed.ok) {
        setError(failed.error);
        setLoading(false);
        return;
      }
      const loaded = results.flatMap((result, index) => {
        if (!result.ok || !result.data.payload) return [];
        const payload = normalizeReportCardPayload(result.data.payload);
        if (!payload) return [];
        return [
          {
            id: generated[index].id,
            payload,
            generatedAt: result.data.generated_at,
          },
        ];
      });
      if (loaded.length !== generated.length) {
        setError(
          "One or more report cards could not be loaded. Please return to the list and try again.",
        );
        setLoading(false);
        return;
      }
      setCards(loaded);
      setLoading(false);
    })().catch((cause: unknown) => {
      if (cancelled) return;
      setError(
        cause instanceof Error
          ? cause.message
          : "Unable to prepare report cards for printing.",
      );
      setLoading(false);
    });
    return () => {
      cancelled = true;
    };
  }, [router.isReady, classId, termId]);

  return (
    <AppShell
      title="Print report cards"
      breadcrumb={["Academic Management", "Report Cards", "Mass print"]}
      heading="Print report cards"
      subtitle={`${cards.length} report card(s) — one A4 page per student.`}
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
            <section
              className="rc-print-page bg-white px-4 py-4 shadow-sm print:px-0 print:py-0 print:shadow-none"
              key={card.id}
            >
              <OfficialReportCard
                payload={card.payload}
                generatedAt={card.generatedAt}
              />
            </section>
          ))}
        </div>
      ) : null}
      <ReportCardStyles />
    </AppShell>
  );
}
