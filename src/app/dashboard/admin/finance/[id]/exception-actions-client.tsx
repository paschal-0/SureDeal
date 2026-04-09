"use client";

import Link from "next/link";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { AlertTriangle, Loader2, RefreshCw, SquarePen, X } from "lucide-react";
import { ActionOutcome, type ActionOutcomeTone } from "@/app/_components/action-outcome";
import { EmptyStateInlinePermission } from "@/app/_components/empty-states";

interface AdminFinanceExceptionActionsProps {
  transactionId: string;
  escrowId: string | null;
  transactionType: "PAYOUT" | "REFUND";
  currentStatus: "PENDING" | "COMPLETED" | "FAILED" | "REVERSED";
}

type PendingAction = "retry" | "manual" | "escalate" | null;
type ModalAction = "manual" | "escalate" | null;
type ActionOutcomeState = {
  tone: ActionOutcomeTone;
  summary: string;
  affectedCount: number;
  timestamp: string;
  nextLabel?: string;
  nextHref?: string;
} | null;

function timestampLabel() {
  return new Intl.DateTimeFormat("en-US", {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  }).format(new Date());
}

export function AdminFinanceExceptionActions({
  transactionId,
  escrowId,
  transactionType,
  currentStatus,
}: AdminFinanceExceptionActionsProps) {
  const router = useRouter();
  const [pending, setPending] = useState<PendingAction>(null);
  const [modal, setModal] = useState<ModalAction>(null);
  const [note, setNote] = useState("");
  const [outcome, setOutcome] = useState<ActionOutcomeState>(null);

  const triggerRetry = async () => {
    if (!escrowId) {
      setOutcome({
        tone: "failure",
        summary: "Escrow link is required before retry can run.",
        affectedCount: 1,
        timestamp: timestampLabel(),
      });
      return;
    }

    setPending("retry");
    setOutcome(null);
    try {
      const endpoint =
        transactionType === "PAYOUT"
          ? `/api/escrows/${escrowId}/settle`
          : `/api/escrows/${escrowId}/refund`;

      const response = await fetch(endpoint, { method: "POST" });
      const payload = await response.json();

      if (!response.ok) {
        setOutcome({
          tone: "failure",
          summary: payload.error || "Retry failed.",
          affectedCount: 1,
          timestamp: timestampLabel(),
          nextLabel: "Check Exception Queue",
          nextHref: "/dashboard/admin/finance",
        });
        setPending(null);
        return;
      }

      setOutcome({
        tone: "success",
        summary: "Retry queued successfully.",
        affectedCount: 1,
        timestamp: timestampLabel(),
        nextLabel: "Open Exception Queue",
        nextHref: "/dashboard/admin/finance",
      });
      router.refresh();
    } catch {
      setOutcome({
        tone: "failure",
        summary: "Retry failed.",
        affectedCount: 1,
        timestamp: timestampLabel(),
      });
    } finally {
      setPending(null);
    }
  };

  const submitModalAction = async () => {
    if (!modal) return;
    if (note.trim().length < 8) {
      setOutcome({
        tone: "failure",
        summary: "Please provide a clear rationale note before continuing.",
        affectedCount: 1,
        timestamp: timestampLabel(),
      });
      return;
    }

    const pendingKey: PendingAction = modal === "manual" ? "manual" : "escalate";
    const endpoint =
      modal === "manual"
        ? `/api/admin/finance/${transactionId}/manual-resolve`
        : `/api/admin/finance/${transactionId}/escalate`;

    setPending(pendingKey);
    setOutcome(null);

    try {
      const response = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ note: note.trim() }),
      });
      const payload = await response.json();

      if (!response.ok) {
        setOutcome({
          tone: "failure",
          summary: payload.error || "Action failed.",
          affectedCount: 1,
          timestamp: timestampLabel(),
          nextLabel: "Open Exception Queue",
          nextHref: "/dashboard/admin/finance",
        });
        setPending(null);
        return;
      }

      setOutcome({
        tone: "success",
        summary:
          modal === "manual"
            ? "Manual resolve completed."
            : "Escalation sent to operations.",
        affectedCount: 1,
        timestamp: timestampLabel(),
        nextLabel: modal === "manual" ? "Review Exception Queue" : "Open Operations Console",
        nextHref: modal === "manual" ? "/dashboard/admin/finance" : "/dashboard/admin/operations",
      });
      setModal(null);
      setNote("");
      router.refresh();
    } catch {
      setOutcome({
        tone: "failure",
        summary: "Action failed.",
        affectedCount: 1,
        timestamp: timestampLabel(),
      });
    } finally {
      setPending(null);
    }
  };

  return (
    <>
      <div className="space-y-3">
        {!escrowId ? <EmptyStateInlinePermission ctaHref="/dashboard/admin/finance" /> : null}
        <button
          type="button"
          onClick={triggerRetry}
          disabled={pending !== null || !escrowId}
          className="group flex w-full items-center justify-between rounded-full bg-[#C8F542] px-6 py-4 font-headline text-lg font-bold text-[#566E00] transition-all hover:shadow-lg hover:shadow-[#C8F542]/20 disabled:opacity-60 md:text-base"
        >
          Retry Transaction
          {pending === "retry" ? (
            <Loader2 className="h-5 w-5 animate-spin" />
          ) : (
            <RefreshCw className="h-5 w-5 transition-transform group-hover:translate-x-1" />
          )}
        </button>

        <button
          type="button"
          onClick={() => setModal("manual")}
          disabled={pending !== null || currentStatus === "COMPLETED"}
          className="group flex w-full items-center justify-between rounded-full bg-[#E1E3DD] dark:bg-[#1B2540] px-6 py-4 font-headline text-lg font-bold text-[#191C18] dark:text-[#EFF2EB] transition-colors hover:bg-[#E7E9E2] dark:bg-[#171F3D] disabled:opacity-60 md:text-base"
        >
          Manual Resolve
          {pending === "manual" ? (
            <Loader2 className="h-5 w-5 animate-spin" />
          ) : (
            <SquarePen className="h-5 w-5 transition-transform group-hover:translate-x-1" />
          )}
        </button>

        <Link
          href={escrowId ? `/dashboard/escrows/${escrowId}` : "/dashboard/escrows"}
          className="group flex w-full items-center justify-between rounded-full border-2 border-[#C4C9AF] dark:border-[#2A3550] px-6 py-4 font-headline text-lg font-bold text-[#191C18] dark:text-[#EFF2EB] transition-colors hover:bg-[#F2F4ED] dark:bg-[#0B1227] md:text-base"
        >
          Open Escrow
          <span className="transition-transform group-hover:translate-x-1">-&gt;</span>
        </Link>

        <div className="mt-4 border-t border-[#E7E9E2] pt-4">
          <button
            type="button"
            onClick={() => setModal("escalate")}
            disabled={pending !== null}
            className="flex w-full items-center justify-center gap-2 rounded-full px-6 py-3 font-headline text-lg font-bold text-[#BA1A1A] transition-colors hover:bg-[#FFDAD6]/40 disabled:opacity-60 md:text-base"
          >
            <AlertTriangle className="h-5 w-5" />
            Escalate to Operations
          </button>
        </div>
      </div>

      {outcome ? (
        <div className="mt-4">
          <ActionOutcome
            tone={outcome.tone}
            actionSummary={outcome.summary}
            affectedCount={outcome.affectedCount}
            timestamp={outcome.timestamp}
            nextBestAction={outcome.nextLabel ? { label: outcome.nextLabel, href: outcome.nextHref } : undefined}
          />
        </div>
      ) : null}

      {modal ? (
        <div className="fixed inset-0 z-[70] flex items-center justify-center bg-[#191C18]/45 p-4">
          <div className="w-full max-w-xl rounded-3xl bg-white dark:bg-[#111A42] p-6 shadow-2xl">
            <div className="mb-4 flex items-start justify-between gap-4">
              <div>
                <h4 className="font-headline text-2xl font-bold tracking-tight md:text-xl">
                  {modal === "manual" ? "Manual Resolve" : "Escalate to Operations"}
                </h4>
                <p className="mt-1 text-sm text-[#444935] dark:text-[#9EA8CC]">
                  {modal === "manual"
                    ? "This will mark the exception as manually resolved."
                    : "This will send this exception to operations queue for intervention."}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setModal(null)}
                className="rounded-full p-2 text-[#747963] dark:text-[#8B97B5] transition-colors hover:bg-[#F2F4ED] dark:bg-[#0B1227]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div>
              <label className="mb-2 block text-[10px] font-bold uppercase tracking-[0.2em] text-[#747963] dark:text-[#8B97B5]">
                Rationale Note (Required)
              </label>
              <textarea
                value={note}
                onChange={(event) => setNote(event.target.value)}
                className="min-h-[120px] w-full rounded-2xl border border-[#C4C9AF] dark:border-[#2A3550]/40 bg-[#F8FAF3] dark:bg-[#050813] p-3 text-sm text-[#191C18] dark:text-[#EFF2EB] focus:border-transparent focus:outline-none focus:ring-2 focus:ring-[#C8F542]"
                placeholder="Describe why this action is being taken."
                maxLength={1000}
              />
            </div>

            <div className="mt-5 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setModal(null)}
                className="rounded-xl border border-[#C4C9AF] dark:border-[#2A3550]/40 px-4 py-2 text-xs font-bold uppercase tracking-widest text-[#444935] dark:text-[#9EA8CC] transition-colors hover:bg-[#F2F4ED] dark:bg-[#0B1227]"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={submitModalAction}
                disabled={pending !== null}
                className="inline-flex items-center gap-2 rounded-xl bg-[#191C18] px-4 py-2 text-xs font-bold uppercase tracking-widest text-white transition-opacity hover:opacity-90 disabled:opacity-60"
              >
                {pending === "manual" || pending === "escalate" ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : null}
                Confirm
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </>
  );
}


