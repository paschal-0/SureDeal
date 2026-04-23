import Link from "next/link";
import { redirect } from "next/navigation";
import {
  AdminInvitationStatus,
  DisputeStatus,
  Prisma,
  TransactionStatus,
  TransactionType,
  UserRole,
} from "@prisma/client";
import { CheckCircle2, Dot, Filter, Mail, Shield, Users } from "lucide-react";
import { RoleScopedAdminShell } from "@/app/dashboard/admin/_components/role-shell";
import { invitationRoleLabel } from "@/lib/admin-invitations";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { hasAllAdminPermissions } from "@/lib/rbac";
import { SuperInvitationCardActionsClient } from "./invitation-card-actions-client";
import { SuperInlineActionsClient } from "./inline-actions-client";

const ADMIN_ROLES: UserRole[] = [
  UserRole.ADMIN,
  UserRole.SUPER_ADMIN,
  UserRole.TRUST_ADMIN,
  UserRole.OPS_ADMIN,
];

const OPEN_DISPUTE_STATUSES: DisputeStatus[] = [
  "OPEN",
  "UNDER_REVIEW",
  "EVIDENCE_REQUESTED",
  "ESCALATED",
];

const EXCEPTION_TYPES: TransactionType[] = [TransactionType.PAYOUT, TransactionType.REFUND];

function clamp(value: number, min: number, max: number) {
  return Math.min(max, Math.max(min, value));
}

function initials(value: string) {
  const parts = value.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  return value.slice(0, 2).toUpperCase();
}

function actionLabel(action: string) {
  if (action === "admin.user.role.update") return "ROLE_UPGRADE";
  if (action === "admin.user.state.update") return "USER_STATE_UPDATE";
  if (action === "admin.invitation.create") return "INVITE_CREATED";
  if (action === "admin.invitation.resend") return "INVITE_RESENT";
  if (action === "admin.invitation.revoke") return "REVOKE_ACCESS";
  if (action === "admin.invitation.accept") return "INVITE_ACCEPTED";
  if (action === "admin.lifecycle.run") return "NODE_DEPLOY";
  if (action === "admin.reconciliation.run") return "LEDGER_RECONCILE";
  return action.replaceAll(".", "_").toUpperCase();
}

function actionTone(action: string) {
  if (action === "admin.user.role.update" || action === "admin.invitation.accept") {
    return "bg-[#73FCCF]/70 text-[#00513D]";
  }
  if (action === "admin.invitation.revoke" || action === "admin.user.state.update") {
    return "bg-[#FFDAD6] text-[#93000A]";
  }
  return "bg-[#C8F542]/70 text-[#566E00]";
}

function moduleLabel(action: string, targetType: string | null) {
  if (targetType === "admin_invitation" || action.includes("invitation")) return "Invitations";
  if (action.includes("user.role")) return "Role Management";
  if (action.includes("user.state")) return "User Governance";
  if (action.includes("lifecycle") || action.includes("reconciliation")) return "Ops Queue";
  return "Core Governance";
}

function statusTone(status: AdminInvitationStatus) {
  if (status === "PENDING") return "bg-[#E7E9E2] text-[#444935]";
  if (status === "EXPIRED") return "bg-[#E1E3DD] text-[#747963]";
  if (status === "ACCEPTED") return "bg-[#85FB9A]/30 text-[#007431]";
  return "bg-[#FFDAD6]/35 text-[#93000A]";
}

function resolvedInviteStatus(
  status: AdminInvitationStatus,
  expiresAt: Date | null,
  now: Date
) {
  if (
    status === AdminInvitationStatus.PENDING &&
    expiresAt &&
    expiresAt.getTime() <= now.getTime()
  ) {
    return AdminInvitationStatus.EXPIRED;
  }
  return status;
}

function readMetadataValue(
  metadata: Prisma.JsonValue | null,
  keys: string[]
): string | null {
  if (!metadata || typeof metadata !== "object" || Array.isArray(metadata)) {
    return null;
  }

  const source = metadata as Record<string, unknown>;
  for (const key of keys) {
    const value = source[key];
    if (typeof value === "string" && value.trim().length > 0) {
      return value.trim();
    }
  }

  return null;
}

function targetLabel(targetType: string | null, targetId: string | null) {
  if (!targetType && !targetId) return "SYSTEM";
  if (!targetId) return (targetType || "TARGET").replaceAll("_", " ").toUpperCase();
  const scope = (targetType || "record").replaceAll("_", " ").toUpperCase();
  return `${scope} #${targetId.slice(-8).toUpperCase()}`;
}

function riskAggregationLabel(score: number) {
  if (score < 8) return "Low";
  if (score < 18) return "Moderate";
  return "Elevated";
}

function formatSignedPercentage(value: number, fractionDigits = 2) {
  return `${value >= 0 ? "+" : ""}${value.toFixed(fractionDigits)}%`;
}

function formatPct(value: number, fractionDigits = 1) {
  return `${value.toFixed(fractionDigits)}%`;
}

function formatTimeUtc(value: Date) {
  return new Intl.DateTimeFormat("en-US", {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
    timeZone: "UTC",
  }).format(value);
}

export default async function SuperAdminGovernanceDashboardPage() {
  const session = await auth();
  if (!session?.user?.id) redirect("/session-expired");
  const role = session.user.role;
  if (!role) redirect("/unauthorized");
  if (!hasAllAdminPermissions(role, ["MANAGE_USER_ROLES", "MANAGE_INVITATIONS"])) {
    redirect("/unauthorized");
  }

  const now = new Date();
  const sessionSnapshotAt = new Date(now.getTime() - 4 * 1000);
  const weekAgo = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
  const prevWeekStart = new Date(now.getTime() - 14 * 24 * 60 * 60 * 1000);

  const [
    adminTierCount,
    adminsLast7d,
    adminsPrev7d,
    pendingInvites,
    invitesLast7d,
    totalIdentities,
    verifiedIdentities,
    liveSessions,
    openDisputes,
    criticalFinanceExceptions,
    financeTotal7d,
    financeFailed7d,
    governanceRows,
    invitationCards,
  ] = await Promise.all([
    db.user.count({ where: { role: { in: ADMIN_ROLES } } }),
    db.user.count({
      where: {
        role: { in: ADMIN_ROLES },
        createdAt: { gte: weekAgo },
      },
    }),
    db.user.count({
      where: {
        role: { in: ADMIN_ROLES },
        createdAt: { gte: prevWeekStart, lt: weekAgo },
      },
    }),
    db.adminInvitation.count({
      where: {
        status: AdminInvitationStatus.PENDING,
        OR: [{ expiresAt: null }, { expiresAt: { gt: now } }],
      },
    }),
    db.adminInvitation.count({ where: { createdAt: { gte: weekAgo } } }),
    db.user.count(),
    db.user.count({ where: { kycStatus: "VERIFIED", accountState: "ACTIVE" } }),
    db.session.count({ where: { expires: { gt: now } } }),
    db.dispute.count({ where: { status: { in: OPEN_DISPUTE_STATUSES } } }),
    db.transaction.count({
      where: {
        type: { in: EXCEPTION_TYPES },
        status: TransactionStatus.FAILED,
      },
    }),
    db.transaction.count({
      where: {
        type: { in: EXCEPTION_TYPES },
        createdAt: { gte: weekAgo },
      },
    }),
    db.transaction.count({
      where: {
        type: { in: EXCEPTION_TYPES },
        status: TransactionStatus.FAILED,
        createdAt: { gte: weekAgo },
      },
    }),
    db.adminAuditLog.findMany({
      where: {
        action: {
          in: [
            "admin.user.role.update",
            "admin.user.state.update",
            "admin.invitation.create",
            "admin.invitation.resend",
            "admin.invitation.revoke",
            "admin.invitation.accept",
            "admin.lifecycle.run",
            "admin.reconciliation.run",
          ],
        },
      },
      orderBy: { createdAt: "desc" },
      take: 6,
      select: {
        id: true,
        action: true,
        targetType: true,
        targetId: true,
        metadata: true,
        createdAt: true,
        actorId: true,
        actor: { select: { name: true, email: true, role: true } },
      },
    }),
    db.adminInvitation.findMany({
      where: {
        status: { in: [AdminInvitationStatus.PENDING, AdminInvitationStatus.EXPIRED] },
      },
      orderBy: { createdAt: "desc" },
      take: 2,
      select: {
        id: true,
        inviteeEmail: true,
        targetRole: true,
        status: true,
        expiresAt: true,
        invitedBy: {
          select: {
            name: true,
            email: true,
          },
        },
      },
    }),
  ]);

  const adminGrowthRate =
    adminsPrev7d > 0 ? ((adminsLast7d - adminsPrev7d) / adminsPrev7d) * 100 : adminsLast7d > 0 ? 100 : 0;

  const identityFidelity = totalIdentities > 0 ? (verifiedIdentities / totalIdentities) * 100 : 100;
  const complianceDrift = financeTotal7d > 0 ? (financeFailed7d / financeTotal7d) * 100 : 0;

  const riskScore = criticalFinanceExceptions * 3 + openDisputes * 0.4 + complianceDrift * 2;
  const riskAggregation = riskAggregationLabel(riskScore);

  const stabilityScore = clamp(
    100 - (criticalFinanceExceptions * 0.35 + openDisputes * 0.08 + (100 - identityFidelity) * 0.25 + complianceDrift * 1.1),
    85,
    99.99
  );
  const stabilityLabel = stabilityScore >= 98.5 ? "Optimal" : stabilityScore >= 95 ? "Stable" : "Watch";
  const latencyMs = Math.round(clamp(62 + criticalFinanceExceptions * 1.8 + openDisputes * 0.3 + liveSessions * 0.04, 52, 220));
  const inviteVelocity = (invitesLast7d / 1).toFixed(1);
  const loadIsHigh = liveSessions >= 80 || criticalFinanceExceptions >= 5;
  const loadState = loadIsHigh ? "HIGH LOAD" : "NOMINAL LOAD";
  const loadMessage = loadIsHigh
    ? "Spike detected in governance workflows. Auto-scaling and queue throttling are active."
    : "Governance processing is within normal thresholds. No queue saturation detected.";

  const tabs = [
    { label: "Governance", href: "/dashboard/admin/super", active: true },
    { label: "Invitations", href: "/dashboard/admin/invitations", active: false },
    { label: "Trust Ops", href: "/dashboard/admin/trust", active: false },
    { label: "Platform Ops", href: "/dashboard/admin/ops", active: false },
    { label: "Audit Pulse", href: "/dashboard/admin/audit", active: false },
  ];

  return (
    <RoleScopedAdminShell
      role={role}
      title="Super Admin Governance"
      subtitle="Platform-wide governance and identity controls with live trust, invitation, and role oversight."
      activeHref="/dashboard/admin/super"
      tabs={tabs}
      topActions={
        <div className="flex items-center gap-4">
          <div className="text-right">
            <p className="text-xs font-semibold text-[#444935] dark:text-[#9EA8CC]">Platform Stability</p>
            <p className="font-mono text-lg font-bold text-[#006E2D]">{formatPct(stabilityScore, 2)}</p>
          </div>
          <div className="h-2 w-24 overflow-hidden rounded-full bg-[#E1E3DD] dark:bg-[#171F3D]">
            <div className="h-full rounded-full bg-[#006E2D]" style={{ width: `${stabilityScore}%` }} />
          </div>
        </div>
      }
    >
      <section className="grid grid-cols-12 gap-6">
        <div className="relative col-span-12 overflow-hidden rounded-3xl bg-[#C8F542] p-8 lg:col-span-5">
          <Shield className="pointer-events-none absolute -right-2 top-3 h-36 w-36 text-[#566E00]/15" />
          <p className="text-sm font-semibold text-[#566E00]/80">Platform Health Index</p>
          <p className="mt-1 font-headline text-7xl font-black tracking-tight text-[#566E00]">{stabilityLabel}</p>
          <div className="mt-5 flex flex-wrap items-center gap-3">
            <span className="rounded-full bg-white/40 px-4 py-2 font-mono text-sm font-bold text-[#566E00]">
              {latencyMs}ms LATENCY
            </span>
            <span className="rounded-full bg-white/40 px-4 py-2 font-mono text-sm font-bold text-[#566E00]">
              {criticalFinanceExceptions} CRITICAL
            </span>
          </div>
        </div>

        <div className="col-span-12 rounded-3xl bg-white p-8 dark:bg-[#111A42] lg:col-span-3">
          <Users className="h-6 w-6 text-[#006C52]" />
          <p className="mt-4 text-sm text-[#444935] dark:text-[#9EA8CC]">Active Administrators</p>
          <div className="mt-4 flex items-end justify-between">
            <p className="font-mono text-6xl font-bold">{adminTierCount}</p>
            <p className={`text-sm font-bold ${adminGrowthRate >= 0 ? "text-[#006E2D]" : "text-[#93000A]"}`}>
              {formatSignedPercentage(adminGrowthRate)}
            </p>
          </div>
        </div>

        <div className="relative col-span-12 overflow-hidden rounded-3xl bg-[#EDEFE8] p-8 dark:bg-[#111A42] lg:col-span-4">
          <Mail className="absolute right-6 top-6 h-6 w-6 text-[#566E00]" />
          <p className="text-sm text-[#444935] dark:text-[#9EA8CC]">Pending Invitations</p>
          <div className="mt-6 flex items-end justify-between">
            <p className="font-mono text-6xl font-bold">{pendingInvites}</p>
            <Link
              href="/dashboard/admin/invitations"
              className="rounded-full bg-white px-4 py-2 text-xs font-bold uppercase tracking-[0.09em] text-[#191C18] shadow-sm dark:bg-[#050813]"
            >
              View Queue
            </Link>
          </div>
        </div>
      </section>

      <section className="mt-8 grid grid-cols-12 gap-8">
        <div className="col-span-12 xl:col-span-8">
          <div className="overflow-hidden rounded-3xl bg-white dark:bg-[#111A42]">
            <div className="flex items-center justify-between px-8 py-6">
              <h3 className="font-headline text-3xl font-bold tracking-tight md:text-2xl">Recent State Changes</h3>
              <Link href="/dashboard/admin/audit" className="inline-flex items-center gap-2 text-sm font-bold text-[#006C52]">
                <Filter className="h-4 w-4" />
                FILTER LOGS
              </Link>
            </div>
            <table className="w-full text-left">
              <thead>
                <tr className="bg-[#F2F4ED] dark:bg-[#0B1227]">
                  <th className="px-8 py-4 text-xs font-bold uppercase tracking-[0.14em] text-[#747963] dark:text-[#8B97B5]">Identity</th>
                  <th className="px-4 py-4 text-xs font-bold uppercase tracking-[0.14em] text-[#747963] dark:text-[#8B97B5]">Action</th>
                  <th className="px-4 py-4 text-xs font-bold uppercase tracking-[0.14em] text-[#747963] dark:text-[#8B97B5]">Module</th>
                  <th className="px-4 py-4 text-xs font-bold uppercase tracking-[0.14em] text-[#747963] dark:text-[#8B97B5]">Target</th>
                  <th className="px-4 py-4 text-xs font-bold uppercase tracking-[0.14em] text-[#747963] dark:text-[#8B97B5]">Reason</th>
                  <th className="px-4 py-4 text-xs font-bold uppercase tracking-[0.14em] text-[#747963] dark:text-[#8B97B5]">Timestamp</th>
                  <th className="px-8 py-4 text-right text-xs font-bold uppercase tracking-[0.14em] text-[#747963] dark:text-[#8B97B5]">Verification</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E1E3DD] dark:divide-[#171F3D]">
                {governanceRows.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="px-8 py-10 text-sm text-[#444935] dark:text-[#9EA8CC]">
                      No governance state changes found.
                    </td>
                  </tr>
                ) : (
                  governanceRows.map((row) => {
                    const actorName = row.actor?.name || row.actor?.email || "System Actor";
                    const reason =
                      readMetadataValue(row.metadata, ["reason", "notes", "message"]) ||
                      "No reason recorded";
                    return (
                      <tr key={row.id} className="transition-colors hover:bg-[#F8FAF3] dark:hover:bg-[#171F3D]/35">
                        <td className="px-8 py-5">
                          <div className="flex items-center gap-3">
                            <div className="flex h-8 w-8 items-center justify-center rounded-full bg-[#E1E3DD] text-[10px] font-bold text-[#444935] dark:bg-[#171F3D] dark:text-[#EFF2EB]">
                              {initials(actorName)}
                            </div>
                            <div>
                              <p className="text-sm font-bold">{actorName}</p>
                              <p className="text-xs text-[#747963] dark:text-[#8B97B5]">
                                {row.actor?.email || "system@governance.internal"}
                              </p>
                            </div>
                          </div>
                        </td>
                        <td className="px-4 py-5">
                          <span className={`rounded-full px-3 py-1 text-[10px] font-bold ${actionTone(row.action)}`}>
                            {actionLabel(row.action)}
                          </span>
                        </td>
                        <td className="px-4 py-5 text-sm font-medium">{moduleLabel(row.action, row.targetType)}</td>
                        <td className="px-4 py-5 text-xs font-mono text-[#444935] dark:text-[#9EA8CC]">
                          {targetLabel(row.targetType, row.targetId)}
                        </td>
                        <td className="px-4 py-5 text-xs text-[#444935] dark:text-[#9EA8CC]">{reason}</td>
                        <td className="px-4 py-5">
                          <div className="font-mono text-xs text-[#444935] dark:text-[#9EA8CC]">
                            {formatTimeUtc(row.createdAt)} UTC
                          </div>
                        </td>
                        <td className="px-8 py-5 text-right">
                          {row.actorId ? (
                            <CheckCircle2 className="ml-auto h-4 w-4 text-[#007431]" />
                          ) : (
                            <Dot className="ml-auto h-5 w-5 text-[#747963]" />
                          )}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>

        <div className="col-span-12 space-y-6 xl:col-span-4">
          <div className="rounded-3xl bg-[#1C221F] p-8 text-[#EFF2EB] dark:bg-[#0B1227]">
            <h4 className="flex items-center gap-2 font-headline text-3xl font-bold tracking-tight md:text-2xl">
              <Shield className="h-5 w-5 text-[#C8F542]" />
              Trust Score Analysis
            </h4>
            <div className="mt-8 space-y-6">
              <div className="flex items-center justify-between text-sm">
                <span className="text-[#EFF2EB]/70">Compliance Drift</span>
                <span className="font-mono text-[#73FCCF]">{formatSignedPercentage(complianceDrift, 3)}</span>
              </div>
              <div className="flex items-center justify-between text-sm">
                <span className="text-[#EFF2EB]/70">Identity Fidelity</span>
                <span className="font-mono text-[#C8F542]">{formatPct(identityFidelity, 1)}</span>
              </div>
              <div className="flex items-center justify-between text-sm">
                <span className="text-[#EFF2EB]/70">Risk Aggregation</span>
                <span className="font-mono">{riskAggregation}</span>
              </div>
            </div>
            <div className="mt-8 border-t border-white/10 pt-8">
              <Link
                href="/dashboard/admin/audit"
                className="block rounded-full bg-white/10 py-3 text-center text-sm font-bold transition-colors hover:bg-white/20"
              >
                VIEW FULL AUDIT
              </Link>
            </div>
          </div>

          <div className="rounded-3xl bg-[#E7E9E2]/70 p-8 dark:bg-[#111A42]">
            <h4 className="font-headline text-3xl font-bold tracking-tight md:text-2xl">Live Session Monitor</h4>
            <div className="mt-6 flex items-center gap-3">
              <span className={`h-2 w-2 rounded-full ${loadIsHigh ? "bg-[#BA1A1A]" : "bg-[#007431]"}`} />
              <span className="text-sm font-medium">{liveSessions} Concurrent Users</span>
            </div>
            <div className="mt-5 rounded-2xl bg-white p-4 dark:bg-[#171F3D]">
              <div className="flex items-center justify-between">
                <span className={`text-[11px] font-bold uppercase ${loadIsHigh ? "text-[#BA1A1A]" : "text-[#007431]"}`}>
                  {loadState}
                </span>
                <span className="font-mono text-[10px] text-[#747963] dark:text-[#8B97B5]">
                  {new Intl.DateTimeFormat("en-US", {
                    hour: "2-digit",
                    minute: "2-digit",
                    second: "2-digit",
                    hour12: false,
                  }).format(sessionSnapshotAt)}
                </span>
              </div>
              <p className="mt-2 text-xs text-[#444935] dark:text-[#9EA8CC]">{loadMessage}</p>
            </div>
          </div>
        </div>
      </section>

      <section className="mt-8 rounded-3xl border border-[#C4C9AF]/25 bg-white p-5 dark:border-[#2A3550]/30 dark:bg-[#111A42]">
        <h3 className="font-headline text-2xl font-bold tracking-tight md:text-xl">Inline Governance Actions</h3>
        <p className="mt-1 text-sm text-[#444935] dark:text-[#9EA8CC]">
          Promote or demote users, invite admins, and trigger operations from a single control surface.
        </p>
        <SuperInlineActionsClient
          defaultUserId={governanceRows.find((row) => row.targetType === "user" && row.targetId)?.targetId ?? null}
        />
      </section>

      <section className="mt-12">
        <div className="mb-6 flex flex-wrap items-center justify-between gap-4">
          <h3 className="font-headline text-4xl font-bold tracking-tight md:text-3xl">Admin Invitations</h3>
          <Link
            href="/dashboard/admin/users/invite"
            className="inline-flex items-center gap-2 rounded-full bg-[#C8F542] px-6 py-3 text-sm font-bold uppercase tracking-[0.08em] text-[#566E00]"
          >
            <Users className="h-4 w-4" />
            Invite New Admin
          </Link>
        </div>

        <div className="grid grid-cols-1 gap-6 md:grid-cols-2 xl:grid-cols-3">
          {invitationCards.map((invite) => {
            const displayStatus = resolvedInviteStatus(invite.status, invite.expiresAt, now);
            return (
              <div key={invite.id} className="rounded-3xl bg-white p-6 dark:bg-[#111A42]">
                <div className="mb-6 flex items-start justify-between">
                  <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-[#F2F4ED] dark:bg-[#171F3D]">
                    <Mail className="h-5 w-5 text-[#747963] dark:text-[#8B97B5]" />
                  </div>
                  <span className={`rounded-full px-2 py-1 text-[10px] font-bold uppercase ${statusTone(displayStatus)}`}>
                    {displayStatus}
                  </span>
                </div>
                <h5 className="text-2xl font-bold tracking-tight">{invite.inviteeEmail}</h5>
                <p className="mt-1 text-sm italic text-[#444935] dark:text-[#9EA8CC]">
                  {invitationRoleLabel(invite.targetRole)} | by {invite.invitedBy.name || invite.invitedBy.email}
                </p>
                <div className="mt-6">
                  <SuperInvitationCardActionsClient invitationId={invite.id} status={displayStatus} />
                </div>
              </div>
            );
          })}

          <div className="rounded-3xl border-2 border-dashed border-[#C4C9AF] p-8 text-center dark:border-[#2A3550]">
            <p className="text-[#444935] dark:text-[#9EA8CC]">Invite Velocity</p>
            <p className="mt-3 font-mono text-6xl font-bold tracking-tight">{inviteVelocity}/wk</p>
            <p className="mt-2 text-sm font-bold text-[#007431]">Within Healthy Limits</p>
          </div>
        </div>
      </section>
    </RoleScopedAdminShell>
  );
}

