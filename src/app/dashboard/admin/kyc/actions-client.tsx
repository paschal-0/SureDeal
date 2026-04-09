"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Check, Info, Loader2, MoreVertical, X } from "lucide-react";

type KycStatus = "NONE" | "PENDING" | "VERIFIED" | "REJECTED";
type RiskTier = "LOW" | "MED" | "HIGH";

interface AdminKycActionsProps {
  userId: string;
  riskTier: RiskTier;
}

const STATUS_OPTIONS: Array<{ label: string; value: KycStatus }> = [
  { label: "Approve", value: "VERIFIED" },
  { label: "Reject", value: "REJECTED" },
  { label: "Request More Info", value: "PENDING" },
];

export function AdminKycActions({ userId, riskTier }: AdminKycActionsProps) {
  const router = useRouter();
  const [loading, setLoading] = useState<KycStatus | null>(null);
  const [notes, setNotes] = useState("");
  const [nextStatus, setNextStatus] = useState<KycStatus>("PENDING");
  const [error, setError] = useState("");
  const [open, setOpen] = useState(false);

  const updateStatus = async (kycStatus: KycStatus) => {
    setLoading(kycStatus);
    setError("");

    try {
      const response = await fetch(`/api/admin/users/${userId}/kyc`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          kycStatus,
          notes: notes || undefined,
        }),
      });
      const data = await response.json();

      if (!response.ok) {
        setError(data.error || "Failed to update KYC status");
        setLoading(null);
        return;
      }

      setOpen(false);
      setNotes("");
      router.refresh();
    } catch {
      setError("Something went wrong. Please try again.");
    } finally {
      setLoading(null);
    }
  };

  return (
    <>
      <div className="flex justify-end gap-2">
        {riskTier === "HIGH" ? (
          <>
            <button
              type="button"
              onClick={() => updateStatus("REJECTED")}
              disabled={!!loading}
              className="rounded-full bg-[#E1E3DD] dark:bg-[#1B2540] px-4 py-2 text-xs font-bold text-[#444935] dark:text-[#9EA8CC] transition-colors hover:bg-[#FFDAD6] hover:text-[#93000A] disabled:opacity-60"
            >
              {loading === "REJECTED" ? "Rejecting..." : "Reject"}
            </button>
            <button
              type="button"
              onClick={() => {
                setNextStatus("PENDING");
                setOpen(true);
              }}
              disabled={!!loading}
              className="rounded-full bg-[#73FCCF] px-4 py-2 text-xs font-bold text-[#007459] transition-colors hover:brightness-95 disabled:opacity-60"
            >
              {loading === "PENDING" ? "Saving..." : "Info"}
            </button>
          </>
        ) : (
          <>
            <button
              type="button"
              onClick={() => updateStatus("VERIFIED")}
              disabled={!!loading}
              className="rounded-full bg-[#C8F542] px-4 py-2 text-xs font-bold text-[#566E00] transition-colors hover:brightness-95 disabled:opacity-60"
            >
              {loading === "VERIFIED" ? "Approving..." : "Approve"}
            </button>
            <button
              type="button"
              onClick={() => updateStatus("REJECTED")}
              disabled={!!loading}
              className="rounded-full p-2 text-[#444935] dark:text-[#9EA8CC] transition-colors hover:bg-[#FFDAD6] hover:text-[#93000A] disabled:opacity-60"
              title="Reject"
            >
              {loading === "REJECTED" ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <X className="h-4 w-4" />
              )}
            </button>
          </>
        )}

        <button
          type="button"
          onClick={() => setOpen(true)}
          className="rounded-full p-2 text-[#444935] dark:text-[#9EA8CC] transition-colors hover:bg-[#E7E9E2] dark:bg-[#171F3D]"
          title="More actions"
        >
          <MoreVertical className="h-4 w-4" />
        </button>
      </div>

      {open ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#191C18]/50 p-4">
          <div className="w-full max-w-lg rounded-3xl border border-[#C4C9AF] dark:border-[#2A3550]/20 bg-white dark:bg-[#111A42] p-6 shadow-2xl">
            <div className="mb-5 flex items-center justify-between">
              <div>
                <h3 className="font-headline text-xl font-bold text-[#191C18] dark:text-[#EFF2EB]">KYC Decision</h3>
                <p className="font-ledger text-xs text-[#747963] dark:text-[#8B97B5]">{userId}</p>
              </div>
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="rounded-full p-2 text-[#747963] dark:text-[#8B97B5] transition-colors hover:bg-[#F2F4ED] dark:bg-[#0B1227] hover:text-[#191C18] dark:text-[#EFF2EB]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="space-y-4">
              <div>
                <label className="mb-2 block text-[10px] font-bold uppercase tracking-[0.2em] text-[#747963] dark:text-[#8B97B5]">
                  Action
                </label>
                <select
                  value={nextStatus}
                  onChange={(event) => setNextStatus(event.target.value as KycStatus)}
                  className="w-full rounded-xl border border-[#C4C9AF] dark:border-[#2A3550]/30 bg-[#F8FAF3] dark:bg-[#050813] px-3 py-2 text-sm text-[#191C18] dark:text-[#EFF2EB] focus:border-transparent focus:outline-none focus:ring-2 focus:ring-[#C8F542]"
                >
                  {STATUS_OPTIONS.map((option) => (
                    <option key={option.value} value={option.value}>
                      {option.label}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="mb-2 block text-[10px] font-bold uppercase tracking-[0.2em] text-[#747963] dark:text-[#8B97B5]">
                  Review Notes
                </label>
                <textarea
                  value={notes}
                  onChange={(event) => setNotes(event.target.value)}
                  placeholder="Optional notes for audit trail..."
                  maxLength={1000}
                  className="min-h-[110px] w-full resize-y rounded-2xl border border-[#C4C9AF] dark:border-[#2A3550]/30 bg-[#F8FAF3] dark:bg-[#050813] p-3 text-sm text-[#191C18] dark:text-[#EFF2EB] focus:border-transparent focus:outline-none focus:ring-2 focus:ring-[#C8F542]"
                />
              </div>

              {error ? (
                <div className="rounded-xl border border-[#BA1A1A]/20 bg-[#FFDAD6] px-3 py-2 text-xs text-[#93000A]">
                  {error}
                </div>
              ) : null}

              <div className="flex items-center justify-between border-t border-[#C4C9AF] dark:border-[#2A3550]/20 pt-4">
                <div className="inline-flex items-center gap-2 text-xs font-bold uppercase tracking-[0.2em] text-[#747963] dark:text-[#8B97B5]">
                  <Info className="h-4 w-4 text-[#006C52]" />
                  Audit Logged
                </div>
                <button
                  type="button"
                  onClick={() => updateStatus(nextStatus)}
                  disabled={!!loading}
                  className="inline-flex items-center gap-2 rounded-full bg-[#C8F542] px-5 py-2 text-xs font-bold uppercase tracking-widest text-[#566E00] transition-colors hover:brightness-95 disabled:opacity-60"
                >
                  {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />}
                  Confirm
                </button>
              </div>
            </div>
          </div>
        </div>
      ) : null}
    </>
  );
}


