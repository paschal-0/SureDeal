"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { AccountState, UserRole } from "@prisma/client";
import { Loader2, MoreVertical, ShieldBan, ShieldCheck, ShieldEllipsis, UserCog, UserRound } from "lucide-react";
import { useRouter } from "next/navigation";
import { ASSIGNABLE_USER_ROLES } from "@/lib/rbac";

interface AdminUserRoleActionsProps {
  actorUserId: string;
  userId: string;
  userName: string;
  currentRole: UserRole;
  currentAccountState: AccountState;
  canManageRoles: boolean;
  canManageState: boolean;
}

const ROLE_LABEL: Record<UserRole, string> = {
  BUYER: "Buyer",
  SELLER: "Seller",
  ADMIN: "Admin (Legacy)",
  SUPER_ADMIN: "Super Admin",
  TRUST_ADMIN: "Trust Admin",
  OPS_ADMIN: "Operations Admin",
};

function roleLabel(role: UserRole) {
  return ROLE_LABEL[role] || role;
}

function buildRoleOptions(currentRole: UserRole) {
  return ASSIGNABLE_USER_ROLES.filter((role) => role !== currentRole);
}

export function AdminUserRoleActions({
  actorUserId,
  userId,
  userName,
  currentRole,
  currentAccountState,
  canManageRoles,
  canManageState,
}: AdminUserRoleActionsProps) {
  const router = useRouter();
  const [menuOpen, setMenuOpen] = useState(false);
  const [changeOpen, setChangeOpen] = useState(false);
  const [revokeOpen, setRevokeOpen] = useState(false);
  const [notes, setNotes] = useState("");
  const [targetRole, setTargetRole] = useState<UserRole>(
    currentRole === UserRole.BUYER ? UserRole.SELLER : UserRole.BUYER
  );
  const [nextRole, setNextRole] = useState<UserRole>(currentRole);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const canEditSelf = actorUserId !== userId;
  const roleOptions = useMemo(() => buildRoleOptions(currentRole), [currentRole]);
  const targetState =
    currentAccountState === AccountState.ACTIVE
      ? AccountState.SUSPENDED
      : AccountState.ACTIVE;
  const stateActionLabel =
    currentAccountState === AccountState.ACTIVE
      ? "Suspend Account"
      : "Reactivate Account";

  async function patchRole(role: UserRole, actionLabel: string) {
    setLoading(true);
    setError("");

    try {
      const response = await fetch(`/api/admin/users/${userId}/role`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          role,
          notes: notes.trim() ? notes.trim() : `${actionLabel} from directory`,
        }),
      });

      const payload = await response.json();
      if (!response.ok) {
        setError(payload.error || "Unable to update role.");
        setLoading(false);
        return;
      }

      setChangeOpen(false);
      setRevokeOpen(false);
      setMenuOpen(false);
      setNotes("");
      router.refresh();
    } catch {
      setError("Unable to update role.");
    } finally {
      setLoading(false);
    }
  }

  async function patchAccountState(accountState: AccountState) {
    setLoading(true);
    setError("");
    try {
      const response = await fetch(`/api/admin/users/${userId}/state`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          accountState,
          reason:
            accountState === AccountState.ACTIVE
              ? "Manual account reactivation from user directory."
              : "Manual account suspension from user directory.",
        }),
      });
      const payload = await response.json();
      if (!response.ok) {
        setError(payload.error || "Unable to update account state.");
        setLoading(false);
        return;
      }

      setMenuOpen(false);
      router.refresh();
    } catch {
      setError("Unable to update account state.");
    } finally {
      setLoading(false);
    }
  }

  if (!canManageRoles && !canManageState) {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-[#F2F4ED] dark:bg-[#0B1227] dark:bg-[#11192B] px-3 py-1 text-[10px] font-bold uppercase tracking-[0.16em] text-[#747963] dark:text-[#8B97B5]">
        <ShieldEllipsis className="h-3.5 w-3.5" />
        Read Only
      </span>
    );
  }

  return (
    <div className="relative inline-flex items-center justify-end">
      <button
        type="button"
        className="rounded-full p-2 text-[#444935] dark:text-[#9EA8CC] dark:text-[#AAB3C8] transition-colors hover:bg-[#E7E9E2] dark:bg-[#171F3D]"
        onClick={() => setMenuOpen((prev) => !prev)}
        aria-label={`Open actions for ${userName}`}
      >
        <MoreVertical className="h-4 w-4" />
      </button>

      {menuOpen ? (
        <div className="absolute right-0 top-10 z-20 w-56 overflow-hidden rounded-2xl border border-[#C4C9AF] dark:border-[#2A3550]/30 dark:border-[#2A3550] bg-white dark:bg-[#111A42] dark:bg-[#121a2f] shadow-xl">
          <Link
            href={`/dashboard/admin/users/${userId}`}
            className="flex items-center gap-2 px-4 py-3 text-sm text-[#191C18] dark:text-[#EFF2EB] transition-colors hover:bg-[#F2F4ED] dark:bg-[#0B1227] dark:bg-[#11192B]"
            onClick={() => setMenuOpen(false)}
          >
            <UserRound className="h-4 w-4" />
            View Profile
          </Link>
          <button
            type="button"
            className="flex w-full items-center gap-2 px-4 py-3 text-left text-sm text-[#191C18] dark:text-[#EFF2EB] transition-colors hover:bg-[#F2F4ED] dark:bg-[#0B1227] dark:bg-[#11192B]"
            onClick={() => {
              setNextRole(currentRole);
              setChangeOpen(true);
              setMenuOpen(false);
            }}
            disabled={!canEditSelf || !canManageRoles}
          >
            <UserCog className="h-4 w-4" />
            Change Role
          </button>
          <button
            type="button"
            className="flex w-full items-center gap-2 px-4 py-3 text-left text-sm text-[#191C18] dark:text-[#EFF2EB] transition-colors hover:bg-[#F2F4ED] dark:bg-[#0B1227] dark:bg-[#11192B]"
            onClick={() => {
              setRevokeOpen(true);
              setMenuOpen(false);
            }}
            disabled={!canEditSelf || !canManageRoles}
          >
            <ShieldBan className="h-4 w-4" />
            Remove Admin Access
          </button>
          <button
            type="button"
            className="flex w-full items-center gap-2 px-4 py-3 text-left text-sm text-[#191C18] dark:text-[#EFF2EB] transition-colors hover:bg-[#F2F4ED] dark:bg-[#0B1227] dark:bg-[#11192B] disabled:cursor-not-allowed disabled:text-[#747963] dark:text-[#8B97B5]"
            title={!canManageState ? "You do not have account-state permissions." : undefined}
            onClick={() => patchAccountState(targetState)}
            disabled={!canEditSelf || !canManageState || loading}
          >
            <ShieldCheck className="h-4 w-4" />
            {stateActionLabel}
          </button>
        </div>
      ) : null}

      {changeOpen ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#191C18]/50 p-4">
          <div className="w-full max-w-lg rounded-3xl border border-[#C4C9AF] dark:border-[#2A3550]/30 dark:border-[#2A3550] bg-white dark:bg-[#111A42] dark:bg-[#121a2f] p-6">
            <h3 className="font-headline text-xl font-bold text-[#191C18] dark:text-[#EFF2EB]">Change User Role</h3>
            <p className="mt-1 text-sm text-[#444935] dark:text-[#9EA8CC] dark:text-[#AAB3C8]">{userName}</p>

            <div className="mt-6 grid gap-4">
              <label className="text-xs font-bold uppercase tracking-[0.16em] text-[#747963] dark:text-[#8B97B5]">
                Current Role
                <div className="mt-2 rounded-xl bg-[#F2F4ED] dark:bg-[#0B1227] dark:bg-[#11192B] px-3 py-2 text-sm font-semibold text-[#191C18] dark:text-[#EFF2EB]">
                  {roleLabel(currentRole)}
                </div>
              </label>

              <label className="text-xs font-bold uppercase tracking-[0.16em] text-[#747963] dark:text-[#8B97B5]">
                Target Role
                <select
                  className="mt-2 w-full rounded-xl border border-[#C4C9AF] dark:border-[#2A3550]/30 dark:border-[#2A3550] bg-[#F8FAF3] dark:bg-[#050813] dark:bg-[#0B1020] px-3 py-2 text-sm text-[#191C18] dark:text-[#EFF2EB] focus:outline-none focus:ring-2 focus:ring-[#C8F542]"
                  value={nextRole}
                  onChange={(event) => setNextRole(event.target.value as UserRole)}
                >
                  <option value={currentRole}>{roleLabel(currentRole)}</option>
                  {roleOptions.map((role) => (
                    <option key={role} value={role}>
                      {roleLabel(role)}
                    </option>
                  ))}
                </select>
              </label>

              <label className="text-xs font-bold uppercase tracking-[0.16em] text-[#747963] dark:text-[#8B97B5]">
                Reason Note
                <textarea
                  className="mt-2 min-h-[88px] w-full rounded-2xl border border-[#C4C9AF] dark:border-[#2A3550]/30 dark:border-[#2A3550] bg-[#F8FAF3] dark:bg-[#050813] dark:bg-[#0B1020] p-3 text-sm text-[#191C18] dark:text-[#EFF2EB] focus:outline-none focus:ring-2 focus:ring-[#C8F542]"
                  value={notes}
                  onChange={(event) => setNotes(event.target.value)}
                  placeholder="Reason for this role update..."
                  maxLength={1000}
                />
              </label>
            </div>

            {error ? (
              <div className="mt-4 rounded-xl border border-[#BA1A1A]/20 bg-[#FFDAD6] px-3 py-2 text-xs text-[#93000A]">
                {error}
              </div>
            ) : null}

            <div className="mt-6 flex items-center justify-end gap-3">
              <button
                type="button"
                className="rounded-full bg-[#F2F4ED] dark:bg-[#0B1227] dark:bg-[#11192B] px-5 py-2 text-sm font-semibold text-[#191C18] dark:text-[#EFF2EB]"
                onClick={() => {
                  setChangeOpen(false);
                  setError("");
                }}
              >
                Cancel
              </button>
              <button
                type="button"
                className="inline-flex items-center gap-2 rounded-full bg-[#C8F542] px-5 py-2 text-sm font-bold text-[#566E00] disabled:opacity-60"
                disabled={loading || nextRole === currentRole || !canEditSelf}
                onClick={() => patchRole(nextRole, "Role change")}
              >
                {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
                Apply Role Change
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {revokeOpen ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#191C18]/50 p-4">
          <div className="w-full max-w-lg rounded-3xl border border-[#C4C9AF] dark:border-[#2A3550]/30 dark:border-[#2A3550] bg-white dark:bg-[#111A42] dark:bg-[#121a2f] p-6">
            <h3 className="font-headline text-xl font-bold text-[#191C18] dark:text-[#EFF2EB]">Remove Admin Access</h3>
            <p className="mt-1 text-sm text-[#444935] dark:text-[#9EA8CC] dark:text-[#AAB3C8]">
              Demote <span className="font-semibold text-[#191C18] dark:text-[#EFF2EB]">{userName}</span> to a non-admin role.
            </p>

            <label className="mt-5 block text-xs font-bold uppercase tracking-[0.16em] text-[#747963] dark:text-[#8B97B5]">
              Target Non-Admin Role
              <select
                className="mt-2 w-full rounded-xl border border-[#C4C9AF] dark:border-[#2A3550]/30 dark:border-[#2A3550] bg-[#F8FAF3] dark:bg-[#050813] dark:bg-[#0B1020] px-3 py-2 text-sm text-[#191C18] dark:text-[#EFF2EB] focus:outline-none focus:ring-2 focus:ring-[#C8F542]"
                value={targetRole}
                onChange={(event) => setTargetRole(event.target.value as UserRole)}
              >
                <option value={UserRole.BUYER}>Buyer</option>
                <option value={UserRole.SELLER}>Seller</option>
              </select>
            </label>

            <label className="mt-4 block text-xs font-bold uppercase tracking-[0.16em] text-[#747963] dark:text-[#8B97B5]">
              Reason Note
              <textarea
                className="mt-2 min-h-[88px] w-full rounded-2xl border border-[#C4C9AF] dark:border-[#2A3550]/30 dark:border-[#2A3550] bg-[#F8FAF3] dark:bg-[#050813] dark:bg-[#0B1020] p-3 text-sm text-[#191C18] dark:text-[#EFF2EB] focus:outline-none focus:ring-2 focus:ring-[#C8F542]"
                value={notes}
                onChange={(event) => setNotes(event.target.value)}
                placeholder="Reason for revoking admin access..."
                maxLength={1000}
              />
            </label>

            {error ? (
              <div className="mt-4 rounded-xl border border-[#BA1A1A]/20 bg-[#FFDAD6] px-3 py-2 text-xs text-[#93000A]">
                {error}
              </div>
            ) : null}

            <div className="mt-6 flex items-center justify-end gap-3">
              <button
                type="button"
                className="rounded-full bg-[#F2F4ED] dark:bg-[#0B1227] dark:bg-[#11192B] px-5 py-2 text-sm font-semibold text-[#191C18] dark:text-[#EFF2EB]"
                onClick={() => {
                  setRevokeOpen(false);
                  setError("");
                }}
              >
                Cancel
              </button>
              <button
                type="button"
                className="inline-flex items-center gap-2 rounded-full bg-[#FFDAD6] px-5 py-2 text-sm font-bold text-[#93000A] disabled:opacity-60"
                disabled={loading || !canEditSelf}
                onClick={() => patchRole(targetRole, "Admin access revoked")}
              >
                {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
                Confirm Revocation
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}


