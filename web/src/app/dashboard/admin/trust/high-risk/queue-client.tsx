"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";

type QueueRow = {
  id: string;
  caseLabel: string;
  amountLabel: string;
  priority: string;
  reviewState: string;
  escalationLevel: string;
  reasonLabel: string;
  riskLabel: string;
  reopenedCount: number;
  requiresSecondaryReview: boolean;
  checklistCompleted: boolean;
  secondaryDecision: string | null;
};

interface HighRiskQueueClientProps {
  rows: QueueRow[];
}

export function HighRiskQueueClient({ rows }: HighRiskQueueClientProps) {
  const router = useRouter();
  const [selectedId, setSelectedId] = useState<string>(rows[0]?.id ?? "");
  const [secondaryNote, setSecondaryNote] = useState("");
  const [checklistNote, setChecklistNote] = useState("");
  const [timelineIntegrity, setTimelineIntegrity] = useState(false);
  const [evidenceCompleteness, setEvidenceCompleteness] = useState(false);
  const [kycStatusVerified, setKycStatusVerified] = useState(false);
  const [payoutHoldChecked, setPayoutHoldChecked] = useState(false);
  const [loading, setLoading] = useState<"secondary" | "checklist" | null>(null);
  const [error, setError] = useState("");
  const [info, setInfo] = useState("");

  const selected = useMemo(
    () => rows.find((row) => row.id === selectedId) ?? null,
    [rows, selectedId]
  );

  const submitSecondary = async (decision: "APPROVE" | "BLOCK") => {
    if (!selectedId) {
      setError("Select a case first.");
      return;
    }
    if (secondaryNote.trim().length < 8) {
      setError("Secondary review note must be at least 8 characters.");
      return;
    }

    setError("");
    setInfo("");
    setLoading("secondary");

    try {
      const response = await fetch(`/api/admin/disputes/${selectedId}/secondary-review`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ decision, note: secondaryNote.trim() }),
      });
      const data = await response.json();
      if (!response.ok) {
        setError(data.error || "Failed to submit secondary review.");
        setLoading(null);
        return;
      }
      setInfo(`Secondary review ${decision === "APPROVE" ? "approved" : "blocked"}.`);
      setSecondaryNote("");
      router.refresh();
    } catch {
      setError("Failed to submit secondary review.");
    } finally {
      setLoading(null);
    }
  };

  const submitChecklist = async () => {
    if (!selectedId) {
      setError("Select a case first.");
      return;
    }

    setError("");
    setInfo("");
    setLoading("checklist");

    try {
      const response = await fetch(`/api/admin/disputes/${selectedId}/checklist`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          timelineIntegrity,
          evidenceCompleteness,
          kycStatusVerified,
          payoutHoldChecked,
          note: checklistNote.trim() || undefined,
        }),
      });
      const data = await response.json();
      if (!response.ok) {
        setError(data.error || "Failed to update checklist.");
        setLoading(null);
        return;
      }

      const completed =
        timelineIntegrity && evidenceCompleteness && kycStatusVerified && payoutHoldChecked;
      setInfo(completed ? "Checklist completed. Case can move to final decision." : "Checklist saved as incomplete.");
      router.refresh();
    } catch {
      setError("Failed to update checklist.");
    } finally {
      setLoading(null);
    }
  };

  return (
    <div className="grid gap-5 xl:grid-cols-[1.35fr_1fr]">
      <div className="overflow-x-auto rounded-3xl border border-[#C4C9AF]/40 bg-white dark:border-[#2A3550]/30 dark:bg-[#111A42]">
        <table className="w-full text-left text-sm">
          <thead className="border-b border-[#E1E3DD] dark:border-[#2A3550]/30">
            <tr className="text-[10px] uppercase tracking-[0.16em] text-[#747963] dark:text-[#8B97B5]">
              <th className="px-4 py-3">Case</th>
              <th className="px-4 py-3">Risk Tier</th>
              <th className="px-4 py-3">State</th>
              <th className="px-4 py-3">Escalation</th>
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 ? (
              <tr>
                <td className="px-4 py-6 text-sm text-[#444935] dark:text-[#9EA8CC]" colSpan={4}>
                  No high-risk or reopened disputes in queue.
                </td>
              </tr>
            ) : (
              rows.map((row) => (
                <tr
                  key={row.id}
                  className={`cursor-pointer border-b border-[#E1E3DD] dark:border-[#2A3550]/20 ${
                    selectedId === row.id ? "bg-[#F2F6DE] dark:bg-[#171F3D]" : ""
                  }`}
                  onClick={() => setSelectedId(row.id)}
                >
                  <td className="px-4 py-3">
                    <p className="font-semibold">{row.caseLabel}</p>
                    <p className="text-[11px] text-[#747963] dark:text-[#8B97B5]">
                      {row.amountLabel} | {row.reasonLabel}
                    </p>
                    <p className="text-[11px] text-[#747963] dark:text-[#8B97B5]">
                      Reopened: {row.reopenedCount} | Secondary: {row.requiresSecondaryReview ? "Required" : "No"}
                    </p>
                  </td>
                  <td className="px-4 py-3 text-xs font-semibold">
                    {row.priority} | {row.riskLabel}
                  </td>
                  <td className="px-4 py-3 text-xs">
                    {row.reviewState}
                    <div className="text-[11px] text-[#747963] dark:text-[#8B97B5]">
                      Secondary: {row.secondaryDecision || "Pending"}
                    </div>
                    <div className="text-[11px] text-[#747963] dark:text-[#8B97B5]">
                      Checklist: {row.checklistCompleted ? "Complete" : "Incomplete"}
                    </div>
                  </td>
                  <td className="px-4 py-3 text-xs">{row.escalationLevel}</td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      <div className="space-y-4 rounded-3xl bg-white p-4 dark:bg-[#111A42]">
        <h3 className="text-lg font-bold">Risk Review Controls</h3>
        <p className="text-xs text-[#444935] dark:text-[#9EA8CC]">
          Selected case: {selected ? selected.caseLabel : "None"}
        </p>

        <div className="rounded-2xl bg-[#F8FAF3] p-3 dark:bg-[#050813]">
          <p className="text-[10px] font-bold uppercase tracking-[0.16em] text-[#747963] dark:text-[#8B97B5]">
            Secondary Review Gate
          </p>
          <textarea
            value={secondaryNote}
            onChange={(event) => setSecondaryNote(event.target.value)}
            placeholder="Secondary reviewer decision note..."
            className="mt-2 h-20 w-full rounded-xl border border-[#C4C9AF] bg-white p-2 text-xs dark:border-[#2A3550]/30 dark:bg-[#111A42]"
          />
          <div className="mt-2 flex gap-2">
            <button
              type="button"
              onClick={() => submitSecondary("APPROVE")}
              disabled={loading !== null}
              className="rounded-lg bg-[#C8F542] px-3 py-2 text-[10px] font-bold uppercase tracking-[0.1em] text-[#566E00] disabled:opacity-60"
            >
              {loading === "secondary" ? <Loader2 className="h-4 w-4 animate-spin" /> : "Approve"}
            </button>
            <button
              type="button"
              onClick={() => submitSecondary("BLOCK")}
              disabled={loading !== null}
              className="rounded-lg bg-[#FFDAD6] px-3 py-2 text-[10px] font-bold uppercase tracking-[0.1em] text-[#93000A] disabled:opacity-60"
            >
              Block
            </button>
          </div>
        </div>

        <div className="rounded-2xl bg-[#F8FAF3] p-3 dark:bg-[#050813]">
          <p className="text-[10px] font-bold uppercase tracking-[0.16em] text-[#747963] dark:text-[#8B97B5]">
            Decision Checklist
          </p>
          <div className="mt-2 space-y-1 text-xs">
            <label className="flex items-center gap-2">
              <input type="checkbox" checked={timelineIntegrity} onChange={(event) => setTimelineIntegrity(event.target.checked)} />
              Timeline integrity confirmed
            </label>
            <label className="flex items-center gap-2">
              <input type="checkbox" checked={evidenceCompleteness} onChange={(event) => setEvidenceCompleteness(event.target.checked)} />
              Evidence completeness confirmed
            </label>
            <label className="flex items-center gap-2">
              <input type="checkbox" checked={kycStatusVerified} onChange={(event) => setKycStatusVerified(event.target.checked)} />
              KYC status verified
            </label>
            <label className="flex items-center gap-2">
              <input type="checkbox" checked={payoutHoldChecked} onChange={(event) => setPayoutHoldChecked(event.target.checked)} />
              Payout hold checks completed
            </label>
          </div>
          <textarea
            value={checklistNote}
            onChange={(event) => setChecklistNote(event.target.value)}
            placeholder="Optional checklist note..."
            className="mt-2 h-16 w-full rounded-xl border border-[#C4C9AF] bg-white p-2 text-xs dark:border-[#2A3550]/30 dark:bg-[#111A42]"
          />
          <button
            type="button"
            onClick={submitChecklist}
            disabled={loading !== null}
            className="mt-2 rounded-lg bg-[#191C18] px-3 py-2 text-[10px] font-bold uppercase tracking-[0.1em] text-white disabled:opacity-60"
          >
            {loading === "checklist" ? <Loader2 className="h-4 w-4 animate-spin" /> : "Save Checklist"}
          </button>
        </div>

        {error ? (
          <p className="rounded-xl bg-[#FFDAD6] px-3 py-2 text-xs text-[#93000A]">{error}</p>
        ) : null}
        {info ? (
          <p className="rounded-xl bg-[#E7F9A2] px-3 py-2 text-xs text-[#445B00]">{info}</p>
        ) : null}
      </div>
    </div>
  );
}
