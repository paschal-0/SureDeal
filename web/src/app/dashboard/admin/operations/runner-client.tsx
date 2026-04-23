"use client";

import { useMemo, useState } from "react";
import { AlertTriangle, Loader2, Play, Plus, RefreshCw, Scale, X } from "lucide-react";
import { ActionOutcome, type ActionOutcomeTone } from "@/app/_components/action-outcome";

type OperationKind = "lifecycle" | "reconciliation" | "dispute";

interface RunResponse {
  message?: string;
  summary?: Record<string, unknown>;
  error?: string;
}

interface AdminOperationsRunnerProps {
  latencyMs: number;
}
type ActionOutcomeState = {
  tone: ActionOutcomeTone;
  summary: string;
  affectedCount: number;
  timestamp: string;
  nextLabel?: string;
  nextHref?: string;
} | null;

function formatSummary(value: unknown) {
  try {
    return JSON.stringify(value, null, 2);
  } catch {
    return String(value);
  }
}

function numberFrom(value: unknown) {
  return typeof value === "number" && Number.isFinite(value) ? value : 0;
}

function summarizeOperation(summary: Record<string, unknown> | null) {
  if (!summary) return { checked: 0, successful: 0, failed: 0, errors: 0 };

  const errorsRaw = summary.errors;
  const errors =
    Array.isArray(errorsRaw) && errorsRaw.every((item) => typeof item === "string")
      ? (errorsRaw as string[]).length
      : 0;

  const funding = (summary.funding as Record<string, unknown> | undefined) || {};
  const payouts = (summary.payouts as Record<string, unknown> | undefined) || {};
  const refunds = (summary.refunds as Record<string, unknown> | undefined) || {};
  const expired = (summary.expired as Record<string, unknown> | undefined) || {};
  const autoReleased = (summary.autoReleased as Record<string, unknown> | undefined) || {};
  const disputes = (summary.disputes as Record<string, unknown> | undefined) || {};

  const checked =
    numberFrom(funding.checked) +
    numberFrom(payouts.checked) +
    numberFrom(refunds.checked) +
    numberFrom(expired.checked) +
    numberFrom(autoReleased.checked) +
    numberFrom(disputes.checked);

  const successful =
    numberFrom(funding.confirmed) +
    numberFrom(payouts.settled) +
    numberFrom(refunds.completed) +
    numberFrom(expired.transitioned) +
    numberFrom(autoReleased.transitionedToCompleted) +
    numberFrom(disputes.escalated);

  const failed = numberFrom(payouts.failed) + numberFrom(refunds.failed) + errors;

  return { checked, successful, failed, errors };
}

export function AdminOperationsRunner({ latencyMs }: AdminOperationsRunnerProps) {
  const [selectedJob, setSelectedJob] = useState<OperationKind>("reconciliation");
  const [runLimit, setRunLimit] = useState("1000");
  const [targetDate, setTargetDate] = useState("");
  const [tags, setTags] = useState<string[]>(["Region: EMEA", "Type: HighValue"]);
  const [loading, setLoading] = useState(false);
  const [outcome, setOutcome] = useState<ActionOutcomeState>(null);
  const [lastSummary, setLastSummary] = useState<Record<string, unknown> | null>(null);

  const configCopy = useMemo(() => {
    if (selectedJob === "lifecycle") {
      return {
        title: "Lifecycle Run",
        subtitle: "Update deal stages",
      };
    }
    if (selectedJob === "dispute") {
      return {
        title: "Dispute Escalation",
        subtitle: "Flag stagnant cases",
      };
    }
    return {
      title: "Reconciliation Run",
      subtitle: "Audit financial flows",
    };
  }, [selectedJob]);

  const runOperation = async () => {
    const nowStamp = () =>
      new Intl.DateTimeFormat("en-US", {
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
        hour12: false,
      }).format(new Date());

    setLoading(true);
    setOutcome(null);

    try {
      const parsedLimit = Number.parseInt(runLimit || "1000", 10);
      const limit = Number.isFinite(parsedLimit) ? Math.min(Math.max(parsedLimit, 1), 200) : 50;

      const endpoint =
        selectedJob === "reconciliation"
          ? "/api/admin/reconciliation/run"
          : "/api/admin/lifecycle/run";

      const payload =
        selectedJob === "reconciliation"
          ? { limit }
          : selectedJob === "dispute"
            ? { limit, disputeEscalationDays: 1 }
            : { limit };

      const response = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = (await response.json()) as RunResponse;

      if (!response.ok) {
        setOutcome({
          tone: "failure",
          summary: data.error || "Operation failed.",
          affectedCount: 0,
          timestamp: nowStamp(),
          nextLabel: "Open Audit Logs",
          nextHref: "/dashboard/admin/audit",
        });
        setLoading(false);
        return;
      }
      const summary = (data.summary as Record<string, unknown> | undefined) || null;
      setLastSummary(summary);
      const stats = summarizeOperation(summary);
      const tone: ActionOutcomeTone =
        stats.failed > 0 && stats.successful > 0
          ? "partial"
          : stats.failed > 0
            ? "failure"
            : "success";
      setOutcome({
        tone,
        summary:
          data.message ||
          (tone === "partial"
            ? `${configCopy.title} completed with warnings.`
            : tone === "failure"
              ? `${configCopy.title} failed.`
              : `${configCopy.title} completed successfully.`),
        affectedCount: stats.checked,
        timestamp: nowStamp(),
        nextLabel: "Open Audit Logs",
        nextHref: "/dashboard/admin/audit",
      });
    } catch {
      setOutcome({
        tone: "failure",
        summary: "Operation failed. Please try again.",
        affectedCount: 0,
        timestamp: nowStamp(),
      });
    } finally {
      setLoading(false);
    }
  };

  return (
    <section className="col-span-12 space-y-8 lg:col-span-7">
      <h2 className="px-2 text-xs font-bold uppercase tracking-[0.2em] text-[#747963] dark:text-[#8B97B5]">
        Job Configuration
      </h2>

      {outcome ? (
        <ActionOutcome
          tone={outcome.tone}
          actionSummary={outcome.summary}
          affectedCount={outcome.affectedCount}
          timestamp={outcome.timestamp}
          nextBestAction={outcome.nextLabel ? { label: outcome.nextLabel, href: outcome.nextHref } : undefined}
        />
      ) : null}

      <div className="grid grid-cols-3 gap-4">
        <button
          type="button"
          onClick={() => setSelectedJob("lifecycle")}
          className={`relative min-h-[10.75rem] min-w-0 rounded-2xl p-5 text-left transition-all sm:p-6 ${
            selectedJob === "lifecycle" ? "bg-[#C8F542] ring-4 ring-[#C8F542]/20" : "bg-white dark:bg-[#111A42]"
          }`}
        >
          <div
            className={`mb-4 flex h-10 w-10 items-center justify-center rounded-full ${
              selectedJob === "lifecycle" ? "bg-[#566E00]/10 text-[#566E00]" : "bg-[#C8F542]/20 text-[#566E00]"
            }`}
          >
            <RefreshCw className="h-5 w-5" />
          </div>
          <h3 className="font-headline text-base font-bold leading-[1.05] tracking-tight sm:text-[1.35rem]">
            Lifecycle Run
          </h3>
          <p className="mt-1 text-[8px] text-[#444935] dark:text-[#9EA8CC]">Update deal stages</p>
        </button>

        <button
          type="button"
          onClick={() => setSelectedJob("reconciliation")}
          className={`relative min-h-[10.75rem] min-w-0 rounded-2xl p-5 text-left transition-all sm:p-6 ${
            selectedJob === "reconciliation" ? "bg-[#C8F542] ring-4 ring-[#C8F542]/20" : "bg-white dark:bg-[#111A42]"
          }`}
        >
          <div
            className={`mb-4 flex h-10 w-10 items-center justify-center rounded-full ${
              selectedJob === "reconciliation"
                ? "bg-[#566E00]/10 text-[#566E00]"
                : "bg-[#C8F542]/20 text-[#566E00]"
            }`}
          >
            <Scale className="h-5 w-5" />
          </div>
          <h3 className="font-headline text-[15px] font-bold leading-[1.05] tracking-tight sm:text-[1.2rem]">
            Reconciliation Run
          </h3>
          <p className="mt-1 text-[8px] text-[#444935] dark:text-[#9EA8CC]">Audit financial flows</p>
        </button>

        <button
          type="button"
          onClick={() => setSelectedJob("dispute")}
          className={`relative min-h-[10.75rem] min-w-0 rounded-2xl p-5 text-left transition-all sm:p-6 ${
            selectedJob === "dispute" ? "bg-[#C8F542] ring-4 ring-[#C8F542]/20" : "bg-white dark:bg-[#111A42]"
          }`}
        >
          <div
            className={`mb-4 flex h-10 w-10 items-center justify-center rounded-full ${
              selectedJob === "dispute"
                ? "bg-[#BA1A1A]/10 text-[#93000A]"
                : "bg-[#FFDAD6] text-[#93000A]"
            }`}
          >
            <AlertTriangle className="h-5 w-5" />
          </div>
          <h3 className="font-headline text-base font-bold leading-[1.05] tracking-tight sm:text-[1.35rem]">
            Dispute Escalation
          </h3>
          <p className="mt-1 text-[8px] text-[#444935] dark:text-[#9EA8CC]">Flag stagnant cases</p>
        </button>
      </div>

      <div className="relative overflow-hidden rounded-3xl bg-[#EDEFE8] dark:bg-[#111A42] p-8">
        <div className="grid grid-cols-1 gap-8 md:grid-cols-2">
          <div className="space-y-3">
            <label className="text-xs font-bold uppercase tracking-widest text-[#747963] dark:text-[#8B97B5]">
              Run Limit (Records)
            </label>
            <input
              value={runLimit}
              onChange={(event) => setRunLimit(event.target.value)}
              inputMode="numeric"
              className="w-full rounded-xl border-none bg-white dark:bg-[#111A42] p-4 font-ledger text-3xl text-[#191C18] dark:text-[#EFF2EB] focus:ring-2 focus:ring-[#C8F542]"
              placeholder="1000"
            />
          </div>
          <div className="space-y-3">
            <label className="text-xs font-bold uppercase tracking-widest text-[#747963] dark:text-[#8B97B5]">
              Target Execution Date
            </label>
            <input
              value={targetDate}
              onChange={(event) => setTargetDate(event.target.value)}
              type="date"
              className="w-full rounded-xl border-none bg-white dark:bg-[#111A42] p-4 text-sm text-[#191C18] dark:text-[#EFF2EB] focus:ring-2 focus:ring-[#C8F542]"
            />
          </div>

          <div className="space-y-3 md:col-span-2">
            <label className="text-xs font-bold uppercase tracking-widest text-[#747963] dark:text-[#8B97B5]">
              Entity Filters (Optional)
            </label>
            <div className="flex flex-wrap gap-2">
              {tags.map((tag) => (
                <span
                  key={tag}
                  className="inline-flex items-center gap-2 rounded-full border border-[#C4C9AF] dark:border-[#2A3550]/40 bg-white dark:bg-[#111A42] px-4 py-2 text-xs text-[#444935] dark:text-[#9EA8CC]"
                >
                  {tag}
                  <button
                    type="button"
                    onClick={() => setTags((prev) => prev.filter((item) => item !== tag))}
                    className="text-[#747963] dark:text-[#8B97B5] transition-colors hover:text-[#BA1A1A]"
                  >
                    <X className="h-3 w-3" />
                  </button>
                </span>
              ))}
              <button
                type="button"
                onClick={() =>
                  setTags((prev) =>
                    prev.length > 3 ? prev : [...prev, `Batch: ${configCopy.title.replace(" Run", "")}`]
                  )
                }
                className="inline-flex items-center gap-1 rounded-full px-4 py-2 text-xs font-bold text-[#006C52] transition-colors hover:bg-[#73FCCF]/20"
              >
                <Plus className="h-3.5 w-3.5" />
                Add Filter
              </button>
            </div>
          </div>
        </div>

        <div className="mt-10 flex justify-end">
          <button
            type="button"
            onClick={runOperation}
            disabled={loading}
            className="inline-flex items-center gap-3 rounded-full bg-gradient-to-r from-[#C8F542] to-[#73FCCF] px-10 py-5 text-2xl font-bold text-[#566E00] shadow-xl shadow-[#C8F542]/30 transition-all hover:brightness-105 disabled:opacity-60"
          >
            {loading ? <Loader2 className="h-5 w-5 animate-spin" /> : <Play className="h-5 w-5" />}
            Run Job
          </button>
        </div>
      </div>

      <div className="relative overflow-hidden rounded-3xl bg-[#EDEFE8] dark:bg-[#111A42] p-8">
        <div className="mb-6 flex items-center justify-between">
          <h4 className="font-headline text-3xl font-bold tracking-tight text-[#191C18] dark:text-[#EFF2EB]">
            System Load Confidence
          </h4>
          <span className="rounded-full bg-[#73FCCF]/30 px-3 py-1 font-ledger text-sm font-bold italic text-[#007459]">
            Nominal
          </span>
        </div>

        <div
          className="relative h-32 w-full overflow-hidden rounded-2xl"
          style={{ background: "linear-gradient(90deg, #3ecfa522 0%, #c8f54222 100%)" }}
        >
          <div className="absolute inset-0 flex items-end">
            <svg className="h-full w-full" preserveAspectRatio="none" viewBox="0 0 900 132">
              <path
                d="M0 80 Q 150 40, 300 90 T 600 50 T 900 110 L 900 132 L 0 132 Z"
                fill="#3ECFA5"
                fillOpacity="0.2"
              />
              <path
                d="M0 100 Q 200 60, 400 100 T 800 80 T 1200 120 L 1200 132 L 0 132 Z"
                fill="#3ECFA5"
                fillOpacity="0.4"
              />
            </svg>
          </div>
          <div className="absolute inset-0 flex items-center justify-center">
            <div className="text-center">
              <div className="font-ledger text-5xl font-black text-[#191C18] dark:text-[#EFF2EB]">
                {latencyMs.toFixed(1)}
                <span className="text-lg">ms</span>
              </div>
              <div className="text-[10px] font-bold uppercase tracking-widest text-[#747963] dark:text-[#8B97B5]">
                Average Latency
              </div>
            </div>
          </div>
        </div>

        {lastSummary ? (
          <pre className="mt-4 overflow-x-auto rounded-xl border border-[#C4C9AF] dark:border-[#2A3550]/30 bg-white dark:bg-[#111A42]/80 p-3 text-xs text-[#444935] dark:text-[#9EA8CC]">
            {formatSummary(lastSummary)}
          </pre>
        ) : null}
      </div>
    </section>
  );
}

