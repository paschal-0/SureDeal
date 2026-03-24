"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { CheckCircle2, Loader2, ShieldAlert, Undo2 } from "lucide-react";

interface AdminKycActionsProps {
  userId: string;
}

export function AdminKycActions({ userId }: AdminKycActionsProps) {
  const router = useRouter();
  const [loading, setLoading] = useState<"VERIFIED" | "REJECTED" | "PENDING" | null>(
    null
  );
  const [notes, setNotes] = useState("");
  const [error, setError] = useState("");

  const updateStatus = async (kycStatus: "VERIFIED" | "REJECTED" | "PENDING") => {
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

      setNotes("");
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
        className="input-field min-h-[72px] resize-y"
        placeholder="Notes (optional)"
        maxLength={1000}
        value={notes}
        onChange={(event) => setNotes(event.target.value)}
      />

      {error && (
        <div className="p-2 rounded-lg bg-sd-danger/10 border border-sd-danger/20 text-sd-danger text-xs">
          {error}
        </div>
      )}

      <div className="flex flex-wrap gap-2">
        <button
          onClick={() => updateStatus("VERIFIED")}
          disabled={!!loading}
          className="btn-primary !py-2 !px-3 text-xs"
        >
          {loading === "VERIFIED" ? (
            <Loader2 className="w-4 h-4 animate-spin" />
          ) : (
            <>
              <CheckCircle2 className="w-4 h-4" /> Verify
            </>
          )}
        </button>
        <button
          onClick={() => updateStatus("REJECTED")}
          disabled={!!loading}
          className="btn-secondary !py-2 !px-3 text-xs text-sd-danger border-sd-danger/30 hover:bg-sd-danger/10"
        >
          {loading === "REJECTED" ? (
            <Loader2 className="w-4 h-4 animate-spin" />
          ) : (
            <>
              <ShieldAlert className="w-4 h-4" /> Reject
            </>
          )}
        </button>
        <button
          onClick={() => updateStatus("PENDING")}
          disabled={!!loading}
          className="btn-secondary !py-2 !px-3 text-xs"
        >
          {loading === "PENDING" ? (
            <Loader2 className="w-4 h-4 animate-spin" />
          ) : (
            <>
              <Undo2 className="w-4 h-4" /> Set Pending
            </>
          )}
        </button>
      </div>
    </div>
  );
}

