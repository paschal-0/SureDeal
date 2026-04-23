"use client";

import Link from "next/link";
import { useState } from "react";
import { AdminInvitationStatus } from "@prisma/client";
import { Loader2 } from "lucide-react";
import { useRouter } from "next/navigation";

interface SuperInvitationCardActionsClientProps {
  invitationId: string;
  status: AdminInvitationStatus;
}

export function SuperInvitationCardActionsClient({
  invitationId,
  status,
}: SuperInvitationCardActionsClientProps) {
  const router = useRouter();
  const [action, setAction] = useState<"resend" | "revoke" | null>(null);
  const [error, setError] = useState("");

  const canResend = status === "PENDING" || status === "EXPIRED";
  const canRevoke = status === "PENDING" || status === "EXPIRED";

  async function resend() {
    if (!canResend) return;
    setError("");
    setAction("resend");
    try {
      const response = await fetch(`/api/admin/invitations/${invitationId}/resend`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ notify: true }),
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) {
        setError(payload.error || "Unable to resend invitation.");
        return;
      }
      router.refresh();
    } catch {
      setError("Unable to resend invitation.");
    } finally {
      setAction(null);
    }
  }

  async function revoke() {
    if (!canRevoke) return;
    setError("");
    setAction("revoke");
    try {
      const response = await fetch(`/api/admin/invitations/${invitationId}/revoke`, {
        method: "POST",
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) {
        setError(payload.error || "Unable to revoke invitation.");
        return;
      }
      router.refresh();
    } catch {
      setError("Unable to revoke invitation.");
    } finally {
      setAction(null);
    }
  }

  return (
    <div>
      <div className="flex gap-2">
        <button
          type="button"
          onClick={resend}
          disabled={!canResend || action !== null}
          className="flex-1 rounded-full bg-[#F2F4ED] py-2 text-xs font-bold uppercase tracking-[0.08em] text-[#191C18] transition-colors hover:bg-[#E1E3DD] disabled:cursor-not-allowed disabled:opacity-50 dark:bg-[#0B1227] dark:text-[#EFF2EB] dark:hover:bg-[#171F3D]"
        >
          {action === "resend" ? <Loader2 className="mx-auto h-3.5 w-3.5 animate-spin" /> : "Resend"}
        </button>
        <button
          type="button"
          onClick={revoke}
          disabled={!canRevoke || action !== null}
          className="flex-1 rounded-full border border-[#FFDAD6] py-2 text-xs font-bold uppercase tracking-[0.08em] text-[#93000A] transition-colors hover:bg-[#FFDAD6]/35 disabled:cursor-not-allowed disabled:opacity-50"
        >
          {action === "revoke" ? <Loader2 className="mx-auto h-3.5 w-3.5 animate-spin" /> : "Revoke"}
        </button>
      </div>

      <div className="mt-2 flex items-center justify-between">
        <Link href={`/dashboard/admin/invitations/${invitationId}`} className="text-[11px] font-bold text-[#006C52] hover:underline">
          View Detail
        </Link>
      </div>

      {error ? <p className="mt-2 text-[11px] text-[#93000A]">{error}</p> : null}
    </div>
  );
}
