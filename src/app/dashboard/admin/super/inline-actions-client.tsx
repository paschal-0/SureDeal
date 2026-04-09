"use client";

import { useState } from "react";
import { Loader2 } from "lucide-react";

interface SuperInlineActionsClientProps {
  defaultUserId: string | null;
}

type BusyAction = "role" | "revoke" | "invite" | "ops" | null;

export function SuperInlineActionsClient({
  defaultUserId,
}: SuperInlineActionsClientProps) {
  const [userId, setUserId] = useState(defaultUserId || "");
  const [targetRole, setTargetRole] = useState<"TRUST_ADMIN" | "OPS_ADMIN" | "SUPER_ADMIN">(
    "TRUST_ADMIN"
  );
  const [fallbackRole, setFallbackRole] = useState<"BUYER" | "SELLER">("BUYER");
  const [reason, setReason] = useState("Role governance update approved by super admin");

  const [inviteEmail, setInviteEmail] = useState("");
  const [inviteRole, setInviteRole] = useState<"TRUST_ADMIN" | "OPS_ADMIN" | "SUPER_ADMIN">(
    "TRUST_ADMIN"
  );
  const [inviteMessage, setInviteMessage] = useState("");
  const [inviteExpiryHours, setInviteExpiryHours] = useState("72");

  const [busyAction, setBusyAction] = useState<BusyAction>(null);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  function resetFeedback() {
    setError("");
    setSuccess("");
  }

  async function applyRoleChange(nextRole: "TRUST_ADMIN" | "OPS_ADMIN" | "SUPER_ADMIN") {
    if (!userId.trim()) {
      setError("User ID is required.");
      return;
    }
    if (reason.trim().length < 8) {
      setError("Role reason must be at least 8 characters.");
      return;
    }

    resetFeedback();
    setBusyAction("role");
    try {
      const response = await fetch(`/api/admin/users/${userId.trim()}/role`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ role: nextRole, notes: reason.trim() }),
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) {
        setError(payload.error || "Failed to apply role change.");
        return;
      }
      setSuccess(`Role updated to ${nextRole}.`);
    } catch {
      setError("Failed to apply role change.");
    } finally {
      setBusyAction(null);
    }
  }

  async function removeAdminAccess() {
    if (!userId.trim()) {
      setError("User ID is required.");
      return;
    }
    if (reason.trim().length < 8) {
      setError("Reason must be at least 8 characters.");
      return;
    }

    resetFeedback();
    setBusyAction("revoke");
    try {
      const response = await fetch(`/api/admin/users/${userId.trim()}/role`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ role: fallbackRole, notes: reason.trim() }),
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) {
        setError(payload.error || "Failed to remove admin access.");
        return;
      }
      setSuccess(`Admin access removed. User demoted to ${fallbackRole}.`);
    } catch {
      setError("Failed to remove admin access.");
    } finally {
      setBusyAction(null);
    }
  }

  async function sendInvite() {
    if (!inviteEmail.trim()) {
      setError("Invitee email is required.");
      return;
    }

    resetFeedback();
    setBusyAction("invite");
    try {
      const parsedHours = Number.parseInt(inviteExpiryHours.trim(), 10);
      const expiryHours =
        Number.isFinite(parsedHours) && parsedHours > 0 ? parsedHours : undefined;

      const response = await fetch("/api/admin/invitations", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: inviteEmail.trim(),
          role: inviteRole,
          expiryHours,
          message: inviteMessage.trim() || undefined,
        }),
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) {
        setError(payload.error || "Failed to send invite.");
        return;
      }
      setSuccess(`Invitation sent to ${inviteEmail.trim()}.`);
      setInviteEmail("");
      setInviteMessage("");
    } catch {
      setError("Failed to send invite.");
    } finally {
      setBusyAction(null);
    }
  }

  async function runOpsTrigger() {
    resetFeedback();
    setBusyAction("ops");
    try {
      const response = await fetch("/api/admin/lifecycle/run", {
        method: "POST",
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) {
        setError(payload.error || "Failed to trigger operations run.");
        return;
      }
      setSuccess("Operations lifecycle run started.");
    } catch {
      setError("Failed to trigger operations run.");
    } finally {
      setBusyAction(null);
    }
  }

  return (
    <div className="mt-5 grid gap-4 lg:grid-cols-3">
      <div className="rounded-2xl bg-[#F2F4ED] p-4 dark:bg-[#0B1227]">
        <p className="text-xs font-bold uppercase tracking-[0.14em] text-[#747963] dark:text-[#8B97B5]">
          Role Governance
        </p>
        <input
          value={userId}
          onChange={(event) => setUserId(event.target.value)}
          className="mt-3 w-full rounded-xl border-none bg-white p-2.5 text-xs text-[#191C18] dark:bg-[#171F3D] dark:text-[#EFF2EB]"
          placeholder="Target user ID"
        />
        <select
          value={targetRole}
          onChange={(event) =>
            setTargetRole(event.target.value as "TRUST_ADMIN" | "OPS_ADMIN" | "SUPER_ADMIN")
          }
          className="mt-3 w-full rounded-xl border-none bg-white p-2.5 text-xs text-[#191C18] dark:bg-[#171F3D] dark:text-[#EFF2EB]"
        >
          <option value="TRUST_ADMIN">Promote to TRUST_ADMIN</option>
          <option value="OPS_ADMIN">Promote to OPS_ADMIN</option>
          <option value="SUPER_ADMIN">Promote to SUPER_ADMIN</option>
        </select>
        <textarea
          value={reason}
          onChange={(event) => setReason(event.target.value)}
          className="mt-3 h-20 w-full rounded-xl border-none bg-white p-3 text-xs text-[#191C18] dark:bg-[#171F3D] dark:text-[#EFF2EB]"
          placeholder="Reason note (required)..."
        />
        <button
          type="button"
          onClick={() => applyRoleChange(targetRole)}
          disabled={busyAction !== null}
          className="mt-3 w-full rounded-full bg-[#C8F542] py-2 text-xs font-bold uppercase tracking-[0.1em] text-[#566E00] disabled:opacity-60"
        >
          {busyAction === "role" ? (
            <Loader2 className="mx-auto h-4 w-4 animate-spin" />
          ) : (
            "Apply Role Change"
          )}
        </button>
      </div>

      <div className="rounded-2xl bg-[#F2F4ED] p-4 dark:bg-[#0B1227]">
        <p className="text-xs font-bold uppercase tracking-[0.14em] text-[#747963] dark:text-[#8B97B5]">
          Admin Invite
        </p>
        <input
          value={inviteEmail}
          onChange={(event) => setInviteEmail(event.target.value)}
          className="mt-3 w-full rounded-xl border-none bg-white p-2.5 text-xs text-[#191C18] dark:bg-[#171F3D] dark:text-[#EFF2EB]"
          placeholder="Invitee email"
        />
        <div className="mt-3 grid grid-cols-2 gap-2">
          <select
            value={inviteRole}
            onChange={(event) =>
              setInviteRole(event.target.value as "TRUST_ADMIN" | "OPS_ADMIN" | "SUPER_ADMIN")
            }
            className="rounded-xl border-none bg-white p-2.5 text-xs text-[#191C18] dark:bg-[#171F3D] dark:text-[#EFF2EB]"
          >
            <option value="TRUST_ADMIN">TRUST_ADMIN</option>
            <option value="OPS_ADMIN">OPS_ADMIN</option>
            <option value="SUPER_ADMIN">SUPER_ADMIN</option>
          </select>
          <input
            value={inviteExpiryHours}
            onChange={(event) => setInviteExpiryHours(event.target.value)}
            className="rounded-xl border-none bg-white p-2.5 text-xs text-[#191C18] dark:bg-[#171F3D] dark:text-[#EFF2EB]"
            placeholder="Expiry hours"
          />
        </div>
        <textarea
          value={inviteMessage}
          onChange={(event) => setInviteMessage(event.target.value)}
          className="mt-3 h-20 w-full rounded-xl border-none bg-white p-3 text-xs text-[#191C18] dark:bg-[#171F3D] dark:text-[#EFF2EB]"
          placeholder="Optional message..."
        />
        <button
          type="button"
          onClick={sendInvite}
          disabled={busyAction !== null}
          className="mt-3 w-full rounded-full bg-[#E7E9E2] py-2 text-xs font-bold uppercase tracking-[0.1em] text-[#191C18] dark:bg-[#171F3D] dark:text-[#EFF2EB] disabled:opacity-60"
        >
          {busyAction === "invite" ? <Loader2 className="mx-auto h-4 w-4 animate-spin" /> : "Send Invite"}
        </button>
      </div>

      <div className="rounded-2xl bg-[#F2F4ED] p-4 dark:bg-[#0B1227]">
        <p className="text-xs font-bold uppercase tracking-[0.14em] text-[#747963] dark:text-[#8B97B5]">
          Revocation & Ops
        </p>
        <select
          value={fallbackRole}
          onChange={(event) => setFallbackRole(event.target.value as "BUYER" | "SELLER")}
          className="mt-3 w-full rounded-xl border-none bg-white p-2.5 text-xs text-[#191C18] dark:bg-[#171F3D] dark:text-[#EFF2EB]"
        >
          <option value="BUYER">Demote to BUYER</option>
          <option value="SELLER">Demote to SELLER</option>
        </select>
        <button
          type="button"
          onClick={removeAdminAccess}
          disabled={busyAction !== null}
          className="mt-3 w-full rounded-full border border-[#FFDAD6] py-2 text-xs font-bold uppercase tracking-[0.1em] text-[#93000A] disabled:opacity-60"
        >
          {busyAction === "revoke" ? (
            <Loader2 className="mx-auto h-4 w-4 animate-spin" />
          ) : (
            "Remove Admin Access"
          )}
        </button>
        <button
          type="button"
          onClick={runOpsTrigger}
          disabled={busyAction !== null}
          className="mt-3 w-full rounded-full bg-[#191C18] py-2 text-xs font-bold uppercase tracking-[0.1em] text-[#F8FAF3] dark:bg-[#050813] disabled:opacity-60"
        >
          {busyAction === "ops" ? (
            <Loader2 className="mx-auto h-4 w-4 animate-spin" />
          ) : (
            "Trigger Ops Run"
          )}
        </button>
      </div>

      <div className="lg:col-span-3">
        {success ? <p className="text-xs text-[#007431]">{success}</p> : null}
        {error ? <p className="mt-1 text-xs text-[#93000A]">{error}</p> : null}
      </div>
    </div>
  );
}
