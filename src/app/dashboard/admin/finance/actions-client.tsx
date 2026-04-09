"use client";

import Link from "next/link";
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
      <span className="text-xs text-[#747963] dark:text-[#8B97B5]">Escrow reference required for retry</span>
    );
  }

  return (
    <div className="space-y-1">
      <div className="flex items-center justify-end gap-3">
        <button
          onClick={trigger}
          disabled={loading}
          className="inline-flex items-center gap-1 text-xs font-bold uppercase tracking-widest text-[#4F6600] transition-opacity hover:opacity-70 disabled:opacity-60"
        >
          {loading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RotateCcw className="h-3.5 w-3.5" />}
          Retry
        </button>
        <Link
          href={`/dashboard/escrows/${escrowId}`}
          className="text-xs font-bold uppercase tracking-widest text-[#444935] dark:text-[#9EA8CC] transition-colors hover:text-[#191C18] dark:text-[#EFF2EB]"
        >
          Manual Resolve
        </Link>
      </div>
      {error ? <p className="text-right text-[10px] text-[#BA1A1A]">{error}</p> : null}
      {success ? <p className="text-right text-[10px] text-[#006C52]">{success}</p> : null}
    </div>
  );
}


