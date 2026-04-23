"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  Loader2,
  ShieldCheck,
  UserCheck,
  UserCog,
  X,
} from "lucide-react";
import { ActionOutcome, type ActionOutcomeTone } from "@/app/_components/action-outcome";

type WorkbenchStatus = "OPEN" | "UNDER_REVIEW" | "EVIDENCE_REQUESTED" | "ESCALATED";
type ResolveDecision = "RESOLVED_BUYER" | "RESOLVED_SELLER";

type LoadingKey =
  | "assign"
  | "evidence"
  | "escalate"
  | "resolveBuyer"
  | "resolveSeller"
  | null;
type ActionOutcomeState = {
  tone: ActionOutcomeTone;
  summary: string;
  affectedCount: number;
  timestamp: string;
  nextLabel?: string;
  nextHref?: string;
} | null;

interface AdminDisputeWorkbenchActionsProps {
  disputeId: string;
  currentAdminId: string;
  assignedAdminId: string | null;
  currentStatus: WorkbenchStatus;
}

export function AdminDisputeWorkbenchActions({
  disputeId,
  currentAdminId,
  assignedAdminId,
}: AdminDisputeWorkbenchActionsProps) {
  const router = useRouter();
  const [actionNotes, setActionNotes] = useState("");
  const [resolveNotes, setResolveNotes] = useState("");
  const [pendingDecision, setPendingDecision] = useState<ResolveDecision | null>(null);
  const [loading, setLoading] = useState<LoadingKey>(null);
  const [error, setError] = useState("");
  const [outcome, setOutcome] = useState<ActionOutcomeState>(null);

  const assignedState = useMemo(() => {
    if (!assignedAdminId) return "unassigned";
    if (assignedAdminId === currentAdminId) return "mine";
    return "other";
  }, [assignedAdminId, currentAdminId]);
  const nowStamp = () =>
    new Intl.DateTimeFormat("en-US", {
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hour12: false,
    }).format(new Date());

  const assignToMe = async () => {
    setLoading("assign");
    setError("");
    setOutcome(null);

    try {
      const response = await fetch(`/api/admin/disputes/${disputeId}/assign`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ assigneeId: currentAdminId }),
      });
      const data = await response.json();

      if (!response.ok) {
        setOutcome({
          tone: "failure",
          summary: data.error || "Failed to update assignment.",
          affectedCount: 1,
          timestamp: nowStamp(),
          nextLabel: "Retry Assignment",
        });
        setLoading(null);
        return;
      }

      setOutcome({
        tone: "success",
        summary: "Case ownership updated.",
        affectedCount: 1,
        timestamp: nowStamp(),
        nextLabel: "Open Audit Trail",
        nextHref: "/dashboard/admin/audit",
      });
      router.refresh();
    } catch {
      setOutcome({
        tone: "failure",
        summary: "Failed to update assignment.",
        affectedCount: 1,
        timestamp: nowStamp(),
      });
    } finally {
      setLoading(null);
    }
  };

  const setStatus = async (status: "EVIDENCE_REQUESTED" | "ESCALATED") => {
    const key = status === "EVIDENCE_REQUESTED" ? "evidence" : "escalate";
    if (status === "ESCALATED" && actionNotes.trim().length < 12) {
      setError("Provide at least 12 characters before escalating.");
      return;
    }
    setLoading(key);
    setError("");
    setOutcome(null);

    try {
      const response = await fetch(`/api/admin/disputes/${disputeId}/status`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          status,
          notes: actionNotes.trim() || undefined,
        }),
      });
      const data = await response.json();

      if (!response.ok) {
        setOutcome({
          tone: "failure",
          summary: data.error || "Failed to update dispute status.",
          affectedCount: 1,
          timestamp: nowStamp(),
        });
        setLoading(null);
        return;
      }

      setOutcome({
        tone: "success",
        summary:
          status === "EVIDENCE_REQUESTED"
            ? "Evidence request has been sent."
            : "Case escalated for priority handling.",
        affectedCount: 1,
        timestamp: nowStamp(),
        nextLabel:
          status === "EVIDENCE_REQUESTED" ? "Track in Dispute Queue" : "Open Operations Console",
        nextHref:
          status === "EVIDENCE_REQUESTED" ? "/dashboard/admin/disputes" : "/dashboard/admin/operations",
      });
      router.refresh();
    } catch {
      setOutcome({
        tone: "failure",
        summary: "Failed to update dispute status.",
        affectedCount: 1,
        timestamp: nowStamp(),
      });
    } finally {
      setLoading(null);
    }
  };

  const openResolve = (decision: ResolveDecision) => {
    setPendingDecision(decision);
    setResolveNotes(actionNotes.trim());
    setError("");
    setOutcome(null);
  };

  const confirmResolve = async () => {
    if (!pendingDecision) return;

    if (resolveNotes.trim().length < 8) {
      setError("Please provide a short rationale before resolving this case.");
      return;
    }

    const key = pendingDecision === "RESOLVED_BUYER" ? "resolveBuyer" : "resolveSeller";
    setLoading(key);
    setError("");
    setOutcome(null);

    try {
      const response = await fetch(`/api/admin/disputes/${disputeId}/resolve`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          decision: pendingDecision,
          notes: resolveNotes.trim(),
        }),
      });
      const data = await response.json();

      if (!response.ok) {
        setOutcome({
          tone: "failure",
          summary: data.error || "Failed to resolve dispute.",
          affectedCount: 1,
          timestamp: nowStamp(),
        });
        setLoading(null);
        return;
      }

      setOutcome({
        tone: "success",
        summary:
          pendingDecision === "RESOLVED_BUYER"
            ? "Case resolved to buyer. Refund flow initiated."
            : "Case resolved to seller. Payout release initiated.",
        affectedCount: 1,
        timestamp: nowStamp(),
        nextLabel: "Open Audit Trail",
        nextHref: "/dashboard/admin/audit",
      });
      setPendingDecision(null);
      setActionNotes("");
      setResolveNotes("");
      router.refresh();
    } catch {
      setOutcome({
        tone: "failure",
        summary: "Failed to resolve dispute.",
        affectedCount: 1,
        timestamp: nowStamp(),
      });
    } finally {
      setLoading(null);
    }
  };

  return (
    <>
      <div className="space-y-4">
        <div className="rounded-2xl bg-[#F2F4ED] dark:bg-[#0B1227] p-3">
          <label className="text-[10px] font-bold uppercase tracking-[0.16em] text-[#747963] dark:text-[#8B97B5]">
            Action Notes
          </label>
          <textarea
            value={actionNotes}
            onChange={(event) => setActionNotes(event.target.value)}
            className="mt-2 min-h-[84px] w-full resize-y rounded-xl border border-[#C4C9AF] dark:border-[#2A3550]/35 bg-white dark:bg-[#111A42] p-3 text-sm text-[#191C18] dark:text-[#EFF2EB] focus:border-transparent focus:outline-none focus:ring-2 focus:ring-[#C8F542]"
            placeholder="Optional context for evidence requests, escalation, or assignment."
            maxLength={5000}
          />
        </div>

        <button
          type="button"
          onClick={assignToMe}
          disabled={loading !== null || assignedState === "mine"}
          className="inline-flex w-full items-center justify-center gap-2 rounded-full bg-[#C8F542] py-4 font-bold text-[#566E00] transition-opacity hover:opacity-90 disabled:opacity-60"
        >
          {loading === "assign" ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : assignedState === "mine" ? (
            <UserCheck className="h-4 w-4" />
          ) : assignedState === "other" ? (
            <UserCog className="h-4 w-4" />
          ) : (
            <UserCheck className="h-4 w-4" />
          )}
          {assignedState === "mine" ? "Assigned to You" : "Assign to Me"}
        </button>

        <button
          type="button"
          onClick={() => setStatus("EVIDENCE_REQUESTED")}
          disabled={loading !== null}
          className="inline-flex w-full items-center justify-center gap-2 rounded-full bg-[#F2F4ED] dark:bg-[#0B1227] py-4 font-bold text-[#191C18] dark:text-[#EFF2EB] transition-colors hover:bg-[#E7E9E2] dark:bg-[#171F3D] disabled:opacity-60"
        >
          {loading === "evidence" ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : (
            <AlertTriangle className="h-4 w-4" />
          )}
          Request Evidence
        </button>

        <button
          type="button"
          onClick={() => setStatus("ESCALATED")}
          disabled={loading !== null}
          className="inline-flex w-full items-center justify-center gap-2 rounded-full bg-[#F2F4ED] dark:bg-[#0B1227] py-4 font-bold text-[#191C18] dark:text-[#EFF2EB] transition-colors hover:bg-[#E7E9E2] dark:bg-[#171F3D] disabled:opacity-60"
        >
          {loading === "escalate" ? <Loader2 className="h-4 w-4 animate-spin" /> : <AlertTriangle className="h-4 w-4" />}
          Escalate
        </button>

        <hr className="border-[#C4C9AF] dark:border-[#2A3550]/25" />

        <p className="text-[10px] font-bold uppercase tracking-[0.2em] text-[#747963] dark:text-[#8B97B5]">Final Resolution</p>

        <button
          type="button"
          onClick={() => openResolve("RESOLVED_BUYER")}
          disabled={loading !== null}
          className="inline-flex w-full flex-col items-center justify-center rounded-2xl border-2 border-[#006C52] py-4 text-[#006C52] transition-colors hover:bg-[#006C52] hover:text-white disabled:opacity-60"
        >
          <span className="text-sm font-bold">Resolve to Buyer</span>
          <span className="text-[10px] font-medium opacity-80">Full Escrow Refund</span>
        </button>

        <button
          type="button"
          onClick={() => openResolve("RESOLVED_SELLER")}
          disabled={loading !== null}
          className="inline-flex w-full flex-col items-center justify-center rounded-2xl border-2 border-[#007431] py-4 text-[#007431] transition-colors hover:bg-[#007431] hover:text-white disabled:opacity-60"
        >
          <span className="text-sm font-bold">Resolve to Seller</span>
          <span className="text-[10px] font-medium opacity-80">Payout Release</span>
        </button>

        {error ? (
          <div className="rounded-xl border border-[#BA1A1A]/20 bg-[#FFDAD6] px-3 py-2 text-xs text-[#93000A]">
            {error}
          </div>
        ) : null}
        {outcome ? (
          <ActionOutcome
            tone={outcome.tone}
            actionSummary={outcome.summary}
            affectedCount={outcome.affectedCount}
            timestamp={outcome.timestamp}
            nextBestAction={outcome.nextLabel ? { label: outcome.nextLabel, href: outcome.nextHref } : undefined}
          />
        ) : null}
      </div>

      {pendingDecision ? (
        <div className="fixed inset-0 z-[70] flex items-center justify-center bg-[#191C18]/45 p-4">
          <div className="w-full max-w-xl rounded-3xl bg-white dark:bg-[#111A42] p-6 shadow-2xl">
            <div className="mb-4 flex items-start justify-between gap-4">
              <div>
                <h4 className="font-headline text-xl font-bold text-[#191C18] dark:text-[#EFF2EB]">Confirm Resolution</h4>
                <p className="mt-1 text-sm text-[#444935] dark:text-[#9EA8CC]">
                  {pendingDecision === "RESOLVED_BUYER"
                    ? "This will trigger a buyer refund."
                    : "This will release payout to seller."}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPendingDecision(null)}
                className="rounded-full p-2 text-[#747963] dark:text-[#8B97B5] transition-colors hover:bg-[#F2F4ED] dark:bg-[#0B1227]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="space-y-3">
              <label className="text-[10px] font-bold uppercase tracking-[0.16em] text-[#747963] dark:text-[#8B97B5]">
                Resolution Rationale (Required)
              </label>
              <textarea
                value={resolveNotes}
                onChange={(event) => setResolveNotes(event.target.value)}
                className="min-h-[110px] w-full resize-y rounded-xl border border-[#C4C9AF] dark:border-[#2A3550]/35 bg-[#F8FAF3] dark:bg-[#050813] p-3 text-sm text-[#191C18] dark:text-[#EFF2EB] focus:border-transparent focus:outline-none focus:ring-2 focus:ring-[#C8F542]"
                placeholder="Describe the decision basis and evidence used."
                maxLength={5000}
              />
            </div>

            <div className="mt-5 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setPendingDecision(null)}
                className="rounded-xl border border-[#C4C9AF] dark:border-[#2A3550]/40 px-4 py-2 text-xs font-bold uppercase tracking-widest text-[#444935] dark:text-[#9EA8CC] transition-colors hover:bg-[#F2F4ED] dark:bg-[#0B1227]"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={confirmResolve}
                disabled={loading !== null}
                className="inline-flex items-center gap-2 rounded-xl bg-[#191C18] px-4 py-2 text-xs font-bold uppercase tracking-widest text-white transition-opacity hover:opacity-90 disabled:opacity-60"
              >
                {loading === "resolveBuyer" || loading === "resolveSeller" ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <ShieldCheck className="h-4 w-4" />
                )}
                Confirm Resolution
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </>
  );
}

