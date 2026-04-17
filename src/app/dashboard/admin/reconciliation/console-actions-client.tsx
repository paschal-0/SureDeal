"use client";

import { useState } from "react";
import { Loader2 } from "lucide-react";

type ReconciliationAction =
  | "ACKNOWLEDGE"
  | "HOLD_PAYOUTS"
  | "APPROVE_RELEASE"
  | "RESOLVE";

interface ReconciliationReviewActionsProps {
  itemId: string;
}

export function ReconciliationReviewActions({ itemId }: ReconciliationReviewActionsProps) {
  const [pending, setPending] = useState<ReconciliationAction | null>(null);
  const [error, setError] = useState("");

  async function runAction(action: ReconciliationAction) {
    setPending(action);
    setError("");
    try {
      const response = await fetch(`/api/admin/reconciliation/review-items/${itemId}/action`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action }),
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) {
        setError(payload.error || "Action failed");
        return;
      }
      window.location.reload();
    } catch {
      setError("Action failed");
    } finally {
      setPending(null);
    }
  }

  const isBusy = pending !== null;

  return (
    <div className="space-y-1">
      <div className="flex flex-wrap justify-end gap-2">
        <button
          type="button"
          onClick={() => runAction("ACKNOWLEDGE")}
          disabled={isBusy}
          className="rounded-full bg-[#E7E9E2] px-3 py-1 text-[10px] font-bold uppercase tracking-[0.1em] text-[#444935] disabled:opacity-60 dark:bg-[#171F3D] dark:text-[#9EA8CC]"
        >
          {pending === "ACKNOWLEDGE" ? <Loader2 className="h-3 w-3 animate-spin" /> : "Ack"}
        </button>
        <button
          type="button"
          onClick={() => runAction("HOLD_PAYOUTS")}
          disabled={isBusy}
          className="rounded-full bg-[#FFDAD6] px-3 py-1 text-[10px] font-bold uppercase tracking-[0.1em] text-[#93000A] disabled:opacity-60"
        >
          {pending === "HOLD_PAYOUTS" ? <Loader2 className="h-3 w-3 animate-spin" /> : "Hold"}
        </button>
        <button
          type="button"
          onClick={() => runAction("APPROVE_RELEASE")}
          disabled={isBusy}
          className="rounded-full bg-[#C8F542] px-3 py-1 text-[10px] font-bold uppercase tracking-[0.1em] text-[#566E00] disabled:opacity-60"
        >
          {pending === "APPROVE_RELEASE" ? <Loader2 className="h-3 w-3 animate-spin" /> : "Approve"}
        </button>
        <button
          type="button"
          onClick={() => runAction("RESOLVE")}
          disabled={isBusy}
          className="rounded-full bg-[#73FCCF] px-3 py-1 text-[10px] font-bold uppercase tracking-[0.1em] text-[#00513D] disabled:opacity-60"
        >
          {pending === "RESOLVE" ? <Loader2 className="h-3 w-3 animate-spin" /> : "Resolve"}
        </button>
      </div>
      {error ? <p className="text-right text-[10px] text-[#BA1A1A]">{error}</p> : null}
    </div>
  );
}

interface PayoutApprovalActionsProps {
  payoutTransactionId: string;
  requiredApprovals: number;
  approvalCount: number;
}

export function PayoutApprovalActions({
  payoutTransactionId,
  requiredApprovals,
  approvalCount,
}: PayoutApprovalActionsProps) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  async function approve() {
    setLoading(true);
    setError("");
    try {
      const response = await fetch(`/api/admin/payouts/${payoutTransactionId}/approve`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ note: "Approved from reconciliation console" }),
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) {
        setError(payload.error || "Approval failed");
        return;
      }
      window.location.reload();
    } catch {
      setError("Approval failed");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="space-y-1">
      <p className="text-right text-[10px] text-[#747963] dark:text-[#8B97B5]">
        {approvalCount}/{requiredApprovals} approvals
      </p>
      <button
        type="button"
        onClick={approve}
        disabled={loading}
        className="rounded-full bg-[#C8F542] px-3 py-1 text-[10px] font-bold uppercase tracking-[0.1em] text-[#566E00] disabled:opacity-60"
      >
        {loading ? <Loader2 className="h-3 w-3 animate-spin" /> : "Approve Payout"}
      </button>
      {error ? <p className="text-right text-[10px] text-[#BA1A1A]">{error}</p> : null}
    </div>
  );
}
