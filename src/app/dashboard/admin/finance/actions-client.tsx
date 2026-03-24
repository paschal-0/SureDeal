"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2, RotateCcw } from "lucide-react";

interface AdminFinanceActionProps {
  escrowId: string | null;
  type: "PAYOUT" | "REFUND";
}

export function AdminFinanceAction({ escrowId, type }: AdminFinanceActionProps) {
  const router = useRouter();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  const trigger = async () => {
    if (!escrowId) return;

    setLoading(true);
    setError("");
    setSuccess("");

    try {
      const endpoint =
        type === "PAYOUT"
          ? `/api/escrows/${escrowId}/settle`
          : `/api/escrows/${escrowId}/refund`;
      const response = await fetch(endpoint, { method: "POST" });
      const data = await response.json();

      if (!response.ok) {
        setError(data.error || "Retry failed");
        setLoading(false);
        return;
      }

      setSuccess(data.message || "Retry triggered");
      router.refresh();
    } catch {
      setError("Retry failed");
    } finally {
      setLoading(false);
    }
  };

  if (!escrowId) {
    return (
      <span className="text-xs text-sd-text-muted">
        Escrow reference required for retry
      </span>
    );
  }

  return (
    <div className="space-y-2">
      <button
        onClick={trigger}
        disabled={loading}
        className="btn-secondary !py-2 !px-3 text-xs justify-center border-sd-primary/30 hover:bg-sd-primary/10"
      >
        {loading ? (
          <Loader2 className="w-4 h-4 animate-spin" />
        ) : (
          <>
            <RotateCcw className="w-4 h-4" />{" "}
            {type === "PAYOUT" ? "Retry Payout" : "Retry Refund"}
          </>
        )}
      </button>
      {error && (
        <p className="text-xs text-sd-danger">{error}</p>
      )}
      {success && (
        <p className="text-xs text-sd-success">{success}</p>
      )}
    </div>
  );
}
