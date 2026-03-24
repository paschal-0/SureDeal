"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { AlertTriangle, CheckCircle2, Loader2, RotateCcw } from "lucide-react";

interface AdminDisputeActionsProps {
  disputeId: string;
}

export function AdminDisputeActions({ disputeId }: AdminDisputeActionsProps) {
  const router = useRouter();
  const [notes, setNotes] = useState("");
  const [loading, setLoading] = useState<
    "seller" | "buyer" | "review" | "evidence" | "escalate" | null
  >(null);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  const resolveDispute = async (decision: "RESOLVED_SELLER" | "RESOLVED_BUYER") => {
    setLoading(decision === "RESOLVED_SELLER" ? "seller" : "buyer");
    setError("");
    setSuccess("");

    try {
      const response = await fetch(`/api/admin/disputes/${disputeId}/resolve`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          decision,
          notes: notes || undefined,
        }),
      });
      const data = await response.json();

      if (!response.ok) {
        setError(data.error || "Failed to resolve dispute");
        setLoading(null);
        return;
      }

      setSuccess(
        decision === "RESOLVED_SELLER"
          ? "Resolved for seller. Release flow triggered."
          : "Resolved for buyer. Refund flow initiated."
      );
      router.refresh();
    } catch {
      setError("Something went wrong. Please try again.");
    } finally {
      setLoading(null);
    }
  };

  const updateDisputeStatus = async (
    status: "UNDER_REVIEW" | "EVIDENCE_REQUESTED" | "ESCALATED"
  ) => {
    const loadingKey =
      status === "UNDER_REVIEW"
        ? "review"
        : status === "EVIDENCE_REQUESTED"
          ? "evidence"
          : "escalate";

    setLoading(loadingKey);
    setError("");
    setSuccess("");

    try {
      const response = await fetch(`/api/admin/disputes/${disputeId}/status`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          status,
          notes: notes || undefined,
        }),
      });
      const data = await response.json();

      if (!response.ok) {
        setError(data.error || "Failed to update dispute status");
        setLoading(null);
        return;
      }

      setSuccess(
        status === "UNDER_REVIEW"
          ? "Dispute moved to under review."
          : status === "EVIDENCE_REQUESTED"
            ? "Parties have been asked for additional evidence."
            : "Dispute escalated for priority handling."
      );
      router.refresh();
    } catch {
      setError("Something went wrong. Please try again.");
    } finally {
      setLoading(null);
    }
  };

  return (
    <div className="space-y-3">
      <textarea
        className="input-field min-h-[90px] resize-y"
        value={notes}
        onChange={(e) => setNotes(e.target.value)}
        placeholder="Admin notes (optional)"
        maxLength={5000}
      />

      {error && (
        <div className="p-2 rounded-lg bg-sd-danger/10 border border-sd-danger/20 text-sd-danger text-xs">
          {error}
        </div>
      )}
      {success && (
        <div className="p-2 rounded-lg bg-sd-success/10 border border-sd-success/20 text-sd-success text-xs">
          {success}
        </div>
      )}

      <div className="flex flex-col sm:flex-row gap-2">
        <button
          onClick={() => resolveDispute("RESOLVED_SELLER")}
          disabled={!!loading}
          className="btn-primary !py-2.5 !px-4 text-xs justify-center"
        >
          {loading === "seller" ? (
            <Loader2 className="w-4 h-4 animate-spin" />
          ) : (
            <>
              <CheckCircle2 className="w-4 h-4" /> Release to Seller
            </>
          )}
        </button>

        <button
          onClick={() => resolveDispute("RESOLVED_BUYER")}
          disabled={!!loading}
          className="btn-secondary !py-2.5 !px-4 text-xs justify-center text-sd-warning border-sd-warning/30 hover:bg-sd-warning/10"
        >
          {loading === "buyer" ? (
            <Loader2 className="w-4 h-4 animate-spin" />
          ) : (
            <>
              <RotateCcw className="w-4 h-4" /> Refund Buyer
            </>
          )}
        </button>
      </div>

      <div className="flex flex-col sm:flex-row gap-2">
        <button
          onClick={() => updateDisputeStatus("UNDER_REVIEW")}
          disabled={!!loading}
          className="btn-secondary !py-2.5 !px-4 text-xs justify-center"
        >
          {loading === "review" ? (
            <Loader2 className="w-4 h-4 animate-spin" />
          ) : (
            <>
              <CheckCircle2 className="w-4 h-4" /> Mark Under Review
            </>
          )}
        </button>

        <button
          onClick={() => updateDisputeStatus("EVIDENCE_REQUESTED")}
          disabled={!!loading}
          className="btn-secondary !py-2.5 !px-4 text-xs justify-center"
        >
          {loading === "evidence" ? (
            <Loader2 className="w-4 h-4 animate-spin" />
          ) : (
            <>
              <RotateCcw className="w-4 h-4" /> Request Evidence
            </>
          )}
        </button>

        <button
          onClick={() => updateDisputeStatus("ESCALATED")}
          disabled={!!loading}
          className="btn-secondary !py-2.5 !px-4 text-xs justify-center text-sd-warning border-sd-warning/30 hover:bg-sd-warning/10"
        >
          {loading === "escalate" ? (
            <Loader2 className="w-4 h-4 animate-spin" />
          ) : (
            <>
              <AlertTriangle className="w-4 h-4" /> Escalate
            </>
          )}
        </button>
      </div>
    </div>
  );
}
