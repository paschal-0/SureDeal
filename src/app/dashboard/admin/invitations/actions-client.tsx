"use client";

import Link from "next/link";
import { useState } from "react";
import { AdminInvitationStatus } from "@prisma/client";
import { Loader2 } from "lucide-react";
import { useRouter } from "next/navigation";

interface InvitationActionsClientProps {
  invitationId: string;
  status: AdminInvitationStatus;
}

export function InvitationActionsClient({
  invitationId,
  status,
}: InvitationActionsClientProps) {
  const router = useRouter();
  const [action, setAction] = useState<"resend" | "copy" | "revoke" | null>(null);
  const [error, setError] = useState("");
  const [copied, setCopied] = useState(false);

  async function resend(notify: boolean) {
    setError("");
    setCopied(false);
    setAction(notify ? "resend" : "copy");
    try {
      const response = await fetch(`/api/admin/invitations/${invitationId}/resend`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ notify }),
      });
      const payload = await response.json();
      if (!response.ok) {
        setError(payload.error || "Unable to refresh invitation link.");
        return;
      }
      if (!notify) {
        await navigator.clipboard.writeText(payload.invitation.link);
        setCopied(true);
      }
      router.refresh();
    } catch {
      setError("Unable to refresh invitation link.");
    } finally {
      setAction(null);
    }
  }

  async function revoke() {
    setError("");
    setCopied(false);
    setAction("revoke");
    try {
      const response = await fetch(`/api/admin/invitations/${invitationId}/revoke`, {
        method: "POST",
      });
      const payload = await response.json();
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

  if (status !== AdminInvitationStatus.PENDING && status !== AdminInvitationStatus.EXPIRED) {
    return (
      <div className="text-right">
        <div className="flex items-center justify-end gap-1">
          <Link
            href={`/dashboard/admin/invitations/${invitationId}`}
            className="rounded-full px-3 py-1.5 text-xs font-bold text-[#4F6600] transition-colors hover:bg-[#F2F4ED] dark:bg-[#0B1227]"
            title="View invitation detail"
          >
            View Detail
          </Link>
          {copied ? (
            <span className="text-xs font-bold text-[#007431]">Copied</span>
          ) : (
            <span className="text-xs text-[#747963] dark:text-[#8B97B5]/80">No actions</span>
          )}
        </div>
        {error ? <p className="mt-1 text-xs text-[#93000A]">{error}</p> : null}
      </div>
    );
  }

  return (
    <div className="text-right">
      <div className="flex items-center justify-end gap-1">
        <Link
          href={`/dashboard/admin/invitations/${invitationId}`}
          className="rounded-full px-3 py-1.5 text-xs font-bold text-[#4F6600] transition-colors hover:bg-[#F2F4ED] dark:bg-[#0B1227]"
          title="View invitation detail"
        >
          View Detail
        </Link>
        <button
          type="button"
          className="rounded-full px-3 py-1.5 text-xs font-bold text-[#4F6600] transition-colors hover:bg-[#F2F4ED] dark:bg-[#0B1227]"
          onClick={() => resend(true)}
          disabled={action !== null}
          title="Resend invitation email"
        >
          {action === "resend" ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : "Resend"}
        </button>
        <button
          type="button"
          className="rounded-full px-3 py-1.5 text-xs font-bold text-[#4F6600] transition-colors hover:bg-[#F2F4ED] dark:bg-[#0B1227]"
          onClick={() => resend(false)}
          disabled={action !== null}
          title="Refresh token and copy invitation link"
        >
          {action === "copy" ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : copied ? "Copied" : "Copy Link"}
        </button>
        <button
          type="button"
          className="rounded-full px-3 py-1.5 text-xs font-bold text-[#93000A] transition-colors hover:bg-[#FFDAD6]/40"
          onClick={revoke}
          disabled={action !== null || status === AdminInvitationStatus.EXPIRED}
          title={status === AdminInvitationStatus.EXPIRED ? "Expired invites cannot be revoked" : "Revoke invitation"}
        >
          {action === "revoke" ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : "Revoke"}
        </button>
      </div>
      {error ? <p className="mt-1 text-xs text-[#93000A]">{error}</p> : null}
    </div>
  );
}


