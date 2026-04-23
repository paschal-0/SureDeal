"use client";

import { useMemo, useState } from "react";
import { UserRole } from "@prisma/client";
import {
  AlertTriangle,
  CheckCircle2,
  Copy,
  Eye,
  Loader2,
  Send,
  Settings2,
  Shield,
  ShieldCheck,
  Trash2,
} from "lucide-react";
import { hasAdminPermission } from "@/lib/rbac";

interface ExistingAdminRecipient {
  email: string;
  role: UserRole;
}

interface InviteComposerClientProps {
  canManageRoles: boolean;
  existingAdminRecipients: ExistingAdminRecipient[];
}

const TARGET_ROLES: Array<{
  role: UserRole;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { role: UserRole.TRUST_ADMIN, label: "Trust Admin", icon: ShieldCheck },
  { role: UserRole.OPS_ADMIN, label: "Ops Admin", icon: Settings2 },
  { role: UserRole.SUPER_ADMIN, label: "Super Admin", icon: Shield },
];

function roleLabel(role: UserRole) {
  if (role === UserRole.TRUST_ADMIN) return "Trust Admin";
  if (role === UserRole.OPS_ADMIN) return "Ops Admin";
  if (role === UserRole.SUPER_ADMIN || role === UserRole.ADMIN) return "Super Admin";
  if (role === UserRole.BUYER) return "Buyer";
  return "Seller";
}

function roleRank(role: UserRole) {
  if (role === UserRole.SUPER_ADMIN || role === UserRole.ADMIN) return 3;
  if (role === UserRole.OPS_ADMIN || role === UserRole.TRUST_ADMIN) return 2;
  return 1;
}

function isValidEmail(email: string) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

function expiryLabelToHours(value: string): number | null {
  if (value === "24 Hours") return 24;
  if (value === "3 Days") return 72;
  if (value === "7 Days") return 168;
  return null;
}

export function InviteComposerClient({
  canManageRoles,
  existingAdminRecipients,
}: InviteComposerClientProps) {
  const [email, setEmail] = useState("");
  const [targetRole, setTargetRole] = useState<UserRole>(UserRole.TRUST_ADMIN);
  const [expiry, setExpiry] = useState("3 Days");
  const [message, setMessage] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState<{
    inviteRef: string;
    link: string;
    createdAt: string;
  } | null>(null);
  const [copied, setCopied] = useState(false);

  const normalizedEmail = email.trim().toLowerCase();

  const conflictingAdmin = useMemo(
    () => existingAdminRecipients.find((item) => item.email.toLowerCase() === normalizedEmail),
    [existingAdminRecipients, normalizedEmail]
  );

  const hasEqualOrHigherConflict = Boolean(
    conflictingAdmin && roleRank(conflictingAdmin.role) >= roleRank(targetRole)
  );

  const permissionRows = useMemo(
    () => [
      {
        label: "Audit & View Logs",
        enabled: hasAdminPermission(targetRole, "AUDIT_READ"),
        icon: Eye,
      },
      {
        label: "Modify Security Groups",
        enabled: hasAdminPermission(targetRole, "MANAGE_USER_ROLES"),
        icon: Settings2,
      },
      {
        label: "Delete API Records",
        enabled: false,
        icon: Trash2,
      },
    ],
    [targetRole]
  );

  async function onCopyLink() {
    if (!success?.link) return;
    try {
      await navigator.clipboard.writeText(success.link);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      setCopied(false);
    }
  }

  async function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setSuccess(null);
    setCopied(false);

    if (!canManageRoles) {
      setError("You do not have permission to invite administrators.");
      return;
    }

    if (!isValidEmail(normalizedEmail)) {
      setError("Enter a valid invitee email.");
      return;
    }

    if (hasEqualOrHigherConflict && conflictingAdmin) {
      setError(`This user already holds the "${roleLabel(conflictingAdmin.role)}" role.`);
      return;
    }

    setLoading(true);
    try {
      const response = await fetch("/api/admin/invitations", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: normalizedEmail,
          role: targetRole,
          expiryHours: expiryLabelToHours(expiry),
          message: message.trim() || undefined,
        }),
      });
      const payload = await response.json();
      if (!response.ok) {
        setError(payload.error || "Unable to create invitation.");
        return;
      }
      setSuccess({
        inviteRef: payload.invitation.id,
        link: payload.invitation.link,
        createdAt: payload.invitation.createdAt,
      });
      setEmail("");
      setMessage("");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="grid grid-cols-1 gap-8 lg:grid-cols-12">
      <div className="space-y-6 lg:col-span-7">
        <div className="rounded-3xl bg-white dark:bg-[#111A42] dark:bg-[#121a2f] p-8 shadow-[0_40px_60px_rgba(25,28,24,0.04)]">
          <form className="space-y-8" onSubmit={onSubmit}>
            <div className="space-y-3">
              <label className="ml-1 block text-sm font-bold uppercase tracking-[0.14em] text-[#444935] dark:text-[#9EA8CC] dark:text-[#AAB3C8]">Invitee Email</label>
              <input
                type="email"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                placeholder="sarah.chen@suredeal.com"
                className="w-full rounded-2xl border-none bg-[#F2F4ED] dark:bg-[#0B1227] dark:bg-[#11192B] px-6 py-4 text-lg text-[#191C18] dark:text-[#EFF2EB] placeholder:text-[#747963] dark:text-[#8B97B5]/45 focus:ring-2 focus:ring-[#C8F542]"
                disabled={loading || !canManageRoles}
              />
              {hasEqualOrHigherConflict && conflictingAdmin ? (
                <div className="flex items-center gap-2 rounded-xl bg-[#FFDAD6]/35 px-4 py-2 text-sm font-medium text-[#BA1A1A]">
                  <AlertTriangle className="h-4 w-4" />
                  This user already holds the &quot;{roleLabel(conflictingAdmin.role)}&quot; role.
                </div>
              ) : null}
            </div>

            <div className="space-y-4">
              <label className="ml-1 block text-sm font-bold uppercase tracking-[0.14em] text-[#444935] dark:text-[#9EA8CC] dark:text-[#AAB3C8]">Target Role</label>
              <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
                {TARGET_ROLES.map((option) => {
                  const selected = targetRole === option.role;
                  const Icon = option.icon;
                  return (
                    <label key={option.role} className="cursor-pointer">
                      <input
                        type="radio"
                        name="targetRole"
                        value={option.role}
                        checked={selected}
                        onChange={() => setTargetRole(option.role)}
                        className="hidden"
                        disabled={loading || !canManageRoles}
                      />
                      <div
                        className={[
                          "rounded-2xl border-2 p-4 text-center transition-all",
                          selected
                            ? "border-[#C8F542] bg-[#C8F542]/20"
                            : "border-transparent bg-[#F2F4ED] dark:bg-[#0B1227] dark:bg-[#11192B]",
                        ].join(" ")}
                      >
                        <Icon className="mx-auto mb-2 h-5 w-5 text-[#4F6600]" />
                        <span className="font-bold text-[#191C18] dark:text-[#EFF2EB]">{option.label}</span>
                      </div>
                    </label>
                  );
                })}
              </div>
            </div>

            <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
              <div className="space-y-3">
                <label className="ml-1 block text-sm font-bold uppercase tracking-[0.14em] text-[#444935] dark:text-[#9EA8CC] dark:text-[#AAB3C8]">Invite Expiry</label>
                <select
                  value={expiry}
                  onChange={(event) => setExpiry(event.target.value)}
                  className="w-full appearance-none rounded-2xl border-none bg-[#F2F4ED] dark:bg-[#0B1227] dark:bg-[#11192B] px-6 py-4 text-[#191C18] dark:text-[#EFF2EB] focus:ring-2 focus:ring-[#C8F542]"
                  disabled={loading || !canManageRoles}
                >
                  <option>24 Hours</option>
                  <option>3 Days</option>
                  <option>7 Days</option>
                  <option>Never</option>
                </select>
              </div>

              <div className="space-y-3">
                <label className="ml-1 block text-sm font-bold uppercase tracking-[0.14em] text-[#444935] dark:text-[#9EA8CC] dark:text-[#AAB3C8]">Priority</label>
                <div className="flex h-[60px] items-center gap-2 rounded-2xl bg-[#F2F4ED] dark:bg-[#0B1227] dark:bg-[#11192B] px-6">
                  <div className="h-3 w-3 rounded-full bg-[#006E2D]" />
                  <span className="font-medium text-[#191C18] dark:text-[#EFF2EB]">Standard Processing</span>
                </div>
              </div>
            </div>

            <div className="space-y-3">
              <label className="ml-1 block text-sm font-bold uppercase tracking-[0.14em] text-[#444935] dark:text-[#9EA8CC] dark:text-[#AAB3C8]">Optional Message</label>
              <textarea
                rows={3}
                value={message}
                onChange={(event) => setMessage(event.target.value)}
                placeholder="Explain the context of this invitation..."
                className="w-full rounded-2xl border-none bg-[#F2F4ED] dark:bg-[#0B1227] dark:bg-[#11192B] px-6 py-4 text-[#191C18] dark:text-[#EFF2EB] placeholder:text-[#747963] dark:text-[#8B97B5]/45 focus:ring-2 focus:ring-[#C8F542]"
                maxLength={1000}
                disabled={loading || !canManageRoles}
              />
            </div>

            {error ? (
              <div className="rounded-xl border border-[#BA1A1A]/20 bg-[#FFDAD6] px-4 py-3 text-sm font-medium text-[#93000A]">
                {error}
              </div>
            ) : null}

            <button
              type="submit"
              disabled={loading || !canManageRoles}
              className="inline-flex w-full items-center justify-center gap-3 rounded-full bg-gradient-to-r from-[#C8F542] to-[#3ECFA5] px-8 py-5 text-lg font-bold text-[#191C18] dark:text-[#EFF2EB] shadow-xl shadow-[#C8F542]/20 transition-transform hover:scale-[1.01] disabled:cursor-not-allowed disabled:opacity-60"
            >
              {loading ? <Loader2 className="h-5 w-5 animate-spin" /> : <Send className="h-5 w-5" />}
              Send Invite
            </button>
          </form>
        </div>
      </div>

      <div className="space-y-8 lg:col-span-5">
        <div className="relative overflow-hidden rounded-3xl bg-[#F2F4ED] dark:bg-[#0B1227] dark:bg-[#11192B] p-8">
          <h3 className="font-headline text-3xl font-bold text-[#191C18] dark:text-[#EFF2EB]">Permission Spectrum</h3>
          <div className="relative z-10 mt-6 space-y-4">
            {permissionRows.map((row) => {
              const RowIcon = row.icon;
              return (
                <div key={row.label} className={["flex items-center justify-between rounded-2xl bg-white dark:bg-[#111A42] dark:bg-[#121a2f] p-4", row.enabled ? "" : "opacity-55"].join(" ")}>
                  <div className="flex items-center gap-3">
                    <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#73FCCF]/30">
                      <RowIcon className="h-4 w-4 text-[#006C52]" />
                    </div>
                    <span className="text-sm font-semibold text-[#191C18] dark:text-[#EFF2EB]">{row.label}</span>
                  </div>
                  <span className={["font-mono text-xs font-bold uppercase", row.enabled ? "text-[#007431]" : "text-[#747963] dark:text-[#8B97B5]"].join(" ")}>
                    {row.enabled ? "Enabled" : "Disabled"}
                  </span>
                </div>
              );
            })}
          </div>
          <p className="mt-6 text-xs italic text-[#444935] dark:text-[#9EA8CC] dark:text-[#AAB3C8]">
            Permissions preview reflects the selected role and current backend policy map.
          </p>
        </div>

        <div className="rounded-3xl bg-[#191C18] p-8 text-[#F8FAF3] shadow-2xl">
          <div className="mb-6 flex items-center gap-4">
            <div className="flex h-12 w-12 items-center justify-center rounded-full bg-[#C8F542] text-[#161F00]">
              <CheckCircle2 className="h-6 w-6" />
            </div>
            <div>
              <h4 className="font-headline text-2xl font-bold">Generated Link</h4>
              <p className="text-xs text-[#F8FAF3]/65">
                {success?.inviteRef ? `Invite #${success.inviteRef}` : "Invite reference pending"}
              </p>
            </div>
          </div>
          <div className="mb-6 rounded-2xl border border-[#F8FAF3]/15 bg-[#F2F4ED] dark:bg-[#0B1227] dark:bg-[#11192B]/10 p-4">
            <code className="block truncate font-mono text-sm text-[#C8F542]">
              {success?.link || "https://suredeal.com/auth/admin-invite/accept?token=..."}
            </code>
          </div>
          <button
            type="button"
            onClick={onCopyLink}
            disabled={!success?.link}
            className="inline-flex w-full items-center justify-center gap-2 rounded-full bg-[#F8FAF3] dark:bg-[#050813] dark:bg-[#0B1020]/10 px-6 py-4 font-bold text-[#F8FAF3] transition-colors hover:bg-[#F8FAF3] dark:bg-[#050813] dark:bg-[#0B1020]/20 disabled:cursor-not-allowed disabled:opacity-45"
          >
            <Copy className="h-4 w-4" />
            {copied ? "Copied" : "Copy Link"}
          </button>
          {success?.createdAt ? (
            <p className="mt-3 text-center text-[11px] font-mono text-[#F8FAF3]/60">
              Created at {new Date(success.createdAt).toLocaleString()}
            </p>
          ) : null}
        </div>

        <div className="flex items-center gap-4 rounded-3xl bg-[#F2F4ED] dark:bg-[#0B1227] dark:bg-[#11192B] p-6">
          <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-gradient-to-r from-[#C8F542] to-[#3ECFA5]">
            <Shield className="h-7 w-7 text-[#161F00]" />
          </div>
          <div>
            <h5 className="font-headline text-2xl font-bold text-[#191C18] dark:text-[#EFF2EB]">High-Confidence Invite</h5>
            <p className="text-xs text-[#444935] dark:text-[#9EA8CC] dark:text-[#AAB3C8]">Validated against IAM policy v4.2. Secure delivery via encrypted TLS 1.3.</p>
          </div>
        </div>
      </div>
    </div>
  );
}


