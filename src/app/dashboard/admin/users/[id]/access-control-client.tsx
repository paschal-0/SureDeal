"use client";

import { useMemo, useState } from "react";
import { AccountState, SecurityReviewStatus, UserRole } from "@prisma/client";
import {
  AlertTriangle,
  Loader2,
  MinusCircle,
  PlusCircle,
  ShieldAlert,
  ShieldCheck,
  UserRoundX,
} from "lucide-react";
import { useRouter } from "next/navigation";
import { AdminPermission, hasAdminPermission } from "@/lib/rbac";

interface AccessControlClientProps {
  actorUserId: string;
  userId: string;
  currentRole: UserRole;
  accountState: AccountState;
  securityReviewStatus: SecurityReviewStatus;
  canManageRoles: boolean;
  canManageState: boolean;
}

type RoleOption = {
  role: UserRole;
  label: string;
  helper: string;
  recommended?: boolean;
  warning?: boolean;
};

const ROLE_OPTIONS: RoleOption[] = [
  {
    role: UserRole.TRUST_ADMIN,
    label: "Verified Enterprise",
    helper: "KYC and disputes management scope",
    recommended: true,
  },
  {
    role: UserRole.OPS_ADMIN,
    label: "Platform Moderator",
    helper: "Finance, operations, and audits scope",
  },
  {
    role: UserRole.SUPER_ADMIN,
    label: "Internal Administrator",
    helper: "Full platform administration access",
    warning: true,
  },
  {
    role: UserRole.BUYER,
    label: "Standard Merchant (Buyer)",
    helper: "Default user privileges",
  },
  {
    role: UserRole.SELLER,
    label: "Standard Merchant (Seller)",
    helper: "Default seller privileges",
  },
];

const PERMISSION_PREVIEW: Array<{ permission: AdminPermission; label: string }> = [
  { permission: "TRANSACTION_GLOBAL_READ", label: "Global transaction visibility" },
  { permission: "DISPUTE_MANAGE", label: "Dispute management" },
  { permission: "KYC_MANAGE", label: "KYC management" },
  { permission: "FINANCE_MANAGE", label: "Finance exception handling" },
  { permission: "OPERATIONS_RUN", label: "Operations jobs execution" },
  { permission: "AUDIT_READ", label: "Audit log access" },
  { permission: "MANAGE_USER_ROLES", label: "User role administration" },
  { permission: "MANAGE_USER_STATE", label: "Account state controls" },
  { permission: "MANAGE_INVITATIONS", label: "Invitation lifecycle controls" },
];

function roleToLabel(role: UserRole) {
  const match = ROLE_OPTIONS.find((item) => item.role === role);
  if (match) return match.label;
  if (role === UserRole.ADMIN) return "Internal Administrator (Legacy)";
  return role;
}

export function AccessControlClient({
  actorUserId,
  userId,
  currentRole,
  accountState,
  securityReviewStatus,
  canManageRoles,
  canManageState,
}: AccessControlClientProps) {
  const router = useRouter();
  const [targetRole, setTargetRole] = useState<UserRole>(currentRole);
  const [reason, setReason] = useState("");
  const [stateReason, setStateReason] = useState("");
  const [reviewNotes, setReviewNotes] = useState("");
  const [loading, setLoading] = useState<"apply" | "revoke" | "state" | "review" | null>(null);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [revokeTarget, setRevokeTarget] = useState<UserRole>(UserRole.BUYER);

  const isSelf = actorUserId === userId;
  const canSubmitRole = canManageRoles && !isSelf;
  const canSubmitState = canManageState && !isSelf;

  const permissionPreview = useMemo(
    () =>
      PERMISSION_PREVIEW.map((item) => ({
        ...item,
        granted: hasAdminPermission(targetRole, item.permission),
      })),
    [targetRole]
  );

  async function updateRole(role: UserRole, mode: "apply" | "revoke") {
    setError("");
    setSuccess("");
    setLoading(mode);

    try {
      const response = await fetch(`/api/admin/users/${userId}/role`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          role,
          notes:
            reason.trim() ||
            (mode === "apply"
              ? "Role updated from access control panel."
              : "Admin access revoked from access control panel."),
        }),
      });

      const payload = await response.json();
      if (!response.ok) {
        setError(payload.error || "Unable to update user role.");
        setLoading(null);
        return;
      }

      setSuccess(payload.message || "Role updated.");
      setReason("");
      setTargetRole(role);
      router.refresh();
    } catch {
      setError("Unable to update user role.");
    } finally {
      setLoading(null);
    }
  }

  async function updateAccountState(nextState: AccountState) {
    setError("");
    setSuccess("");
    setLoading("state");

    try {
      const response = await fetch(`/api/admin/users/${userId}/state`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          accountState: nextState,
          reason:
            stateReason.trim() ||
            (nextState === AccountState.ACTIVE
              ? "Manual account reactivation from access control panel."
              : nextState === AccountState.SUSPENDED
                ? "Manual account suspension from access control panel."
                : "Manual account ban from access control panel."),
        }),
      });

      const payload = await response.json();
      if (!response.ok) {
        setError(payload.error || "Unable to update account state.");
        setLoading(null);
        return;
      }

      setSuccess(payload.message || "Account state updated.");
      setStateReason("");
      router.refresh();
    } catch {
      setError("Unable to update account state.");
    } finally {
      setLoading(null);
    }
  }

  async function finalizeSecurityReview() {
    setError("");
    setSuccess("");
    setLoading("review");

    try {
      const response = await fetch(`/api/admin/users/${userId}/security-review`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          notes: reviewNotes.trim() || "Security review finalized from access control panel.",
        }),
      });
      const payload = await response.json();
      if (!response.ok) {
        setError(payload.error || "Unable to finalize security review.");
        setLoading(null);
        return;
      }

      setSuccess(payload.message || "Security review finalized.");
      setReviewNotes("");
      router.refresh();
    } catch {
      setError("Unable to finalize security review.");
    } finally {
      setLoading(null);
    }
  }

  return (
    <>
      <div className="rounded-3xl border border-[#C4C9AF] dark:border-[#2A3550]/30 dark:border-[#2A3550] bg-white dark:bg-[#111A42] dark:bg-[#121a2f] p-8" id="access-control">
        <div className="mb-8 flex items-center gap-4">
          <span className="rounded-full bg-[#C8F542]/30 p-3 text-[#4F6600]">
            <ShieldCheck className="h-5 w-5" />
          </span>
          <div>
            <h3 className="font-headline text-3xl font-bold text-[#191C18] dark:text-[#EFF2EB]">Privilege Escalation & Roles</h3>
            <p className="text-sm text-[#444935] dark:text-[#9EA8CC] dark:text-[#AAB3C8]">Update user access levels with mandatory safety audit logs.</p>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-8 lg:grid-cols-2">
          <div className="space-y-5">
            <div>
              <label className="mb-3 block text-[10px] font-bold uppercase tracking-[0.16em] text-[#747963] dark:text-[#8B97B5]">
                Current Assignment
              </label>
              <div className="rounded-2xl border-2 border-[#C8F542] bg-[#F2F4ED] dark:bg-[#0B1227] dark:bg-[#11192B] p-4">
                <p className="font-headline text-2xl font-bold text-[#191C18] dark:text-[#EFF2EB]">{roleToLabel(currentRole)}</p>
                <p className="text-sm text-[#444935] dark:text-[#9EA8CC] dark:text-[#AAB3C8]">Current permissions in effect</p>
              </div>
            </div>

            <div>
              <label className="mb-3 block text-[10px] font-bold uppercase tracking-[0.16em] text-[#747963] dark:text-[#8B97B5]">
                Target Role Selection
              </label>
              <div className="space-y-2">
                {ROLE_OPTIONS.map((option) => (
                  <label
                    key={option.role}
                    className="flex cursor-pointer items-start justify-between gap-3 rounded-2xl border border-[#C4C9AF] dark:border-[#2A3550]/30 dark:border-[#2A3550] p-4 transition-colors hover:bg-[#F2F4ED] dark:bg-[#0B1227] dark:bg-[#11192B]"
                  >
                    <div className="flex items-start gap-3">
                      <input
                        type="radio"
                        name="target-role"
                        value={option.role}
                        checked={targetRole === option.role}
                        onChange={() => setTargetRole(option.role)}
                        className="mt-1"
                        disabled={!canManageRoles}
                      />
                      <div>
                        <p className="font-semibold text-[#191C18] dark:text-[#EFF2EB]">{option.label}</p>
                        <p className="text-xs text-[#444935] dark:text-[#9EA8CC] dark:text-[#AAB3C8]">{option.helper}</p>
                      </div>
                    </div>
                    {option.recommended ? (
                      <span className="rounded-full bg-[#73FCCF]/25 px-2 py-1 text-[10px] font-bold uppercase tracking-[0.1em] text-[#006C52]">
                        Recommended
                      </span>
                    ) : null}
                    {option.warning ? <ShieldAlert className="h-4 w-4 text-[#BA1A1A]" /> : null}
                  </label>
                ))}
              </div>
            </div>
          </div>

          <div className="rounded-2xl bg-[#F2F4ED] dark:bg-[#0B1227] dark:bg-[#11192B]/60 p-6">
            <h4 className="mb-4 text-sm font-bold uppercase tracking-[0.12em] text-[#191C18] dark:text-[#EFF2EB]">Privilege Preview</h4>
            <ul className="space-y-3">
              {permissionPreview.map((item) => (
                <li key={item.permission} className="flex items-start gap-2 text-sm text-[#191C18] dark:text-[#EFF2EB]">
                  {item.granted ? (
                    <PlusCircle className="mt-0.5 h-4 w-4 text-[#007431]" />
                  ) : (
                    <MinusCircle className="mt-0.5 h-4 w-4 text-[#747963] dark:text-[#8B97B5]" />
                  )}
                  <span className={item.granted ? "" : "line-through opacity-45"}>{item.label}</span>
                </li>
              ))}
            </ul>

            <div className="mt-6 border-t border-[#C4C9AF] dark:border-[#2A3550]/30 dark:border-[#2A3550] pt-4">
              <label className="mb-2 block text-[10px] font-bold uppercase tracking-[0.16em] text-[#747963] dark:text-[#8B97B5]">
                Reason for Escalation
              </label>
              <textarea
                className="h-24 w-full rounded-2xl border border-[#C4C9AF] dark:border-[#2A3550]/30 dark:border-[#2A3550] bg-white dark:bg-[#111A42] dark:bg-[#121a2f] p-3 text-sm text-[#191C18] dark:text-[#EFF2EB] focus:outline-none focus:ring-2 focus:ring-[#C8F542]"
                placeholder="Specify business justification..."
                value={reason}
                onChange={(event) => setReason(event.target.value)}
                maxLength={1000}
                disabled={!canManageRoles}
              />
            </div>
          </div>
        </div>

        <div className="mt-8 rounded-2xl border border-[#C4C9AF] dark:border-[#2A3550]/30 dark:border-[#2A3550] bg-[#F8FAF3] dark:bg-[#050813] dark:bg-[#0B1020] p-4">
          <label className="mb-2 block text-[10px] font-bold uppercase tracking-[0.16em] text-[#747963] dark:text-[#8B97B5]">
            Account State Reason
          </label>
          <textarea
            className="min-h-[72px] w-full rounded-2xl border border-[#C4C9AF] dark:border-[#2A3550]/30 dark:border-[#2A3550] bg-white dark:bg-[#111A42] dark:bg-[#121a2f] p-3 text-sm text-[#191C18] dark:text-[#EFF2EB] focus:outline-none focus:ring-2 focus:ring-[#C8F542]"
            value={stateReason}
            onChange={(event) => setStateReason(event.target.value)}
            placeholder="Reason for suspend/reactivate/ban actions..."
            maxLength={1000}
            disabled={!canSubmitState}
          />
        </div>

        <div className="mt-8 rounded-2xl border border-[#BA1A1A]/15 bg-[#FFDAD6]/40 p-4">
          <div className="flex items-start gap-3">
            <AlertTriangle className="mt-0.5 h-5 w-5 text-[#93000A]" />
            <div>
              <p className="text-sm font-bold text-[#93000A]">Critical Sensitivity Warning</p>
              <p className="text-xs text-[#93000A]/80">
                Escalating high-privilege roles can bypass parts of manual review. Confirm identity re-verification is complete.
              </p>
            </div>
          </div>
        </div>

        {error ? (
          <div className="mt-4 rounded-xl border border-[#BA1A1A]/20 bg-[#FFDAD6] px-3 py-2 text-xs text-[#93000A]">{error}</div>
        ) : null}
        {success ? (
          <div className="mt-4 rounded-xl border border-[#007431]/20 bg-[#85FB9A]/30 px-3 py-2 text-xs text-[#006E2D]">{success}</div>
        ) : null}

        <div className="mt-6 flex flex-wrap items-center gap-3">
          <button
            type="button"
            className="rounded-full bg-[#E7E9E2] dark:bg-[#171F3D] px-6 py-3 text-sm font-bold text-[#191C18] dark:text-[#EFF2EB] disabled:cursor-not-allowed disabled:opacity-50"
            disabled={!canSubmitState || loading !== null}
            onClick={() =>
              updateAccountState(
                accountState === AccountState.ACTIVE
                  ? AccountState.SUSPENDED
                  : AccountState.ACTIVE
              )
            }
          >
            {loading === "state"
              ? "Updating..."
              : accountState === AccountState.ACTIVE
                ? "Suspend Account"
                : "Reactivate Account"}
          </button>
          <button
            type="button"
            className="inline-flex items-center gap-2 rounded-full bg-[#C8F542] px-6 py-3 text-sm font-extrabold text-[#566E00] shadow-[0_20px_40px_rgba(200,245,66,0.15)] disabled:opacity-50"
            onClick={() => updateRole(targetRole, "apply")}
            disabled={!canSubmitRole || loading !== null || targetRole === currentRole}
          >
            {loading === "apply" ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
            Apply Role Change
          </button>
        </div>
      </div>

      <section className="mt-10 border-t border-[#C4C9AF] dark:border-[#2A3550]/30 dark:border-[#2A3550] pt-10">
        <h3 className="font-headline text-3xl font-bold text-[#BA1A1A]">Administrative Safeguards</h3>
        <div className="mt-5 grid grid-cols-1 gap-6 md:grid-cols-4">
          <div className="rounded-2xl bg-[#F2F4ED] dark:bg-[#0B1227] dark:bg-[#11192B] p-6">
            <h4 className="font-headline text-2xl font-bold text-[#191C18] dark:text-[#EFF2EB]">Reactivate Account</h4>
            <p className="mt-2 text-sm text-[#444935] dark:text-[#9EA8CC] dark:text-[#AAB3C8]">Restore all user privileges and clear temporary soft-locks.</p>
            <button
              type="button"
              className="mt-4 rounded-full border border-[#747963] px-4 py-2 text-sm font-bold text-[#444935] dark:text-[#9EA8CC] dark:text-[#AAB3C8] disabled:cursor-not-allowed disabled:opacity-55"
              disabled={!canSubmitState || loading !== null || accountState === AccountState.ACTIVE}
              onClick={() => updateAccountState(AccountState.ACTIVE)}
            >
              {loading === "state" ? "Updating..." : "Reactivate"}
            </button>
          </div>

          <div className="rounded-2xl bg-[#F2F4ED] dark:bg-[#0B1227] dark:bg-[#11192B] p-6">
            <h4 className="font-headline text-2xl font-bold text-[#191C18] dark:text-[#EFF2EB]">Remove Admin Access</h4>
            <p className="mt-2 text-sm text-[#444935] dark:text-[#9EA8CC] dark:text-[#AAB3C8]">Strip all administrative and moderator capabilities immediately.</p>
            <div className="mt-4 flex items-center gap-2">
              <select
                value={revokeTarget}
                onChange={(event) => setRevokeTarget(event.target.value as UserRole)}
                className="rounded-full border border-[#C4C9AF] dark:border-[#2A3550]/40 dark:border-[#2A3550] bg-white dark:bg-[#111A42] dark:bg-[#121a2f] px-3 py-2 text-xs font-semibold text-[#191C18] dark:text-[#EFF2EB]"
                disabled={!canManageRoles}
              >
                <option value={UserRole.BUYER}>Demote to Buyer</option>
                <option value={UserRole.SELLER}>Demote to Seller</option>
              </select>
              <button
                type="button"
                className="inline-flex items-center gap-2 rounded-full border border-[#BA1A1A] px-4 py-2 text-sm font-bold text-[#BA1A1A] disabled:opacity-50"
                onClick={() => updateRole(revokeTarget, "revoke")}
                disabled={!canSubmitRole || loading !== null}
              >
                {loading === "revoke" ? <Loader2 className="h-4 w-4 animate-spin" /> : <UserRoundX className="h-4 w-4" />}
                Revoke Admin
              </button>
            </div>
          </div>

          <div className="rounded-2xl border border-[#BA1A1A]/20 bg-[#FFDAD6]/30 p-6">
            <h4 className="font-headline text-2xl font-bold text-[#BA1A1A]">Permanent Ban</h4>
            <p className="mt-2 text-sm text-[#93000A]/75">Blacklist identity and linked financial nodes across the network.</p>
            <button
              type="button"
              className="mt-4 rounded-full bg-[#BA1A1A] px-4 py-2 text-sm font-bold text-white disabled:cursor-not-allowed disabled:opacity-50"
              onClick={() => updateAccountState(AccountState.BANNED)}
              disabled={!canSubmitState || loading !== null || accountState === AccountState.BANNED}
            >
              {loading === "state" ? "Updating..." : "Execute Ban"}
            </button>
          </div>

          <div className="rounded-2xl bg-[#F2F4ED] dark:bg-[#0B1227] dark:bg-[#11192B] p-6">
            <h4 className="font-headline text-2xl font-bold text-[#191C18] dark:text-[#EFF2EB]">Finalize Security Review</h4>
            <p className="mt-2 text-sm text-[#444935] dark:text-[#9EA8CC] dark:text-[#AAB3C8]">
              Current status: {securityReviewStatus}. Mark this review as completed with an audit note.
            </p>
            <textarea
              className="mt-3 min-h-[72px] w-full rounded-2xl border border-[#C4C9AF] dark:border-[#2A3550]/30 dark:border-[#2A3550] bg-white dark:bg-[#111A42] dark:bg-[#121a2f] p-3 text-sm text-[#191C18] dark:text-[#EFF2EB] focus:outline-none focus:ring-2 focus:ring-[#C8F542]"
              value={reviewNotes}
              onChange={(event) => setReviewNotes(event.target.value)}
              placeholder="Security review completion note..."
              maxLength={1000}
              disabled={!canSubmitState}
            />
            <button
              type="button"
              className="mt-3 rounded-full bg-[#191C18] px-4 py-2 text-sm font-bold text-white disabled:cursor-not-allowed disabled:opacity-50"
              onClick={finalizeSecurityReview}
              disabled={!canSubmitState || loading !== null || securityReviewStatus === SecurityReviewStatus.COMPLETED}
            >
              {loading === "review" ? "Finalizing..." : "Finalize Review"}
            </button>
          </div>
        </div>
      </section>
    </>
  );
}



