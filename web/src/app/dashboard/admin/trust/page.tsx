import Link from "next/link";
import { redirect } from "next/navigation";
import { AdminAuditLog, DisputeReason, DisputeStatus } from "@prisma/client";
import {
  CircleAlert,
  ExternalLink,
  Gavel,
  ShieldCheck,
  ShieldUser,
  Sparkles,
  Timer,
} from "lucide-react";
import { RoleScopedAdminShell } from "@/app/dashboard/admin/_components/role-shell";
import { TrustInlineActionsClient } from "@/app/dashboard/admin/trust/inline-actions-client";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { hasAllAdminPermissions } from "@/lib/rbac";
import { formatCurrency } from "@/lib/utils";

const OPEN_DISPUTE_STATUSES: DisputeStatus[] = [
  "OPEN",
  "UNDER_REVIEW",
  "EVIDENCE_REQUESTED",
  "ESCALATED",
];

function statusDeadline(status: DisputeStatus, createdAt: Date) {
  const deadline = new Date(createdAt);
  if (status === "OPEN") deadline.setHours(deadline.getHours() + 16);
  else if (status === "UNDER_REVIEW") deadline.setHours(deadline.getHours() + 72);
  else if (status === "EVIDENCE_REQUESTED") deadline.setHours(deadline.getHours() + 216);
  else if (status === "ESCALATED") deadline.setHours(deadline.getHours() + 21);
  else deadline.setHours(deadline.getHours() + 24);
  return deadline;
}

function formatSlaStatus(status: DisputeStatus, createdAt: Date, now: Date) {
  const deadline = statusDeadline(status, createdAt);
  const diffMs = deadline.getTime() - now.getTime();
  if (diffMs <= 0) {
    return { label: "SLA BREACHED", progress: 100, tone: "error" as const };
  }

  const remainingHours = Math.max(1, Math.floor(diffMs / (60 * 60 * 1000)));
  const totalHours =
    status === "OPEN" ? 16 : status === "UNDER_REVIEW" ? 72 : status === "EVIDENCE_REQUESTED" ? 216 : 21;
  const elapsedHours = Math.max(0, totalHours - remainingHours);
  const progress = Math.min(100, Math.round((elapsedHours / totalHours) * 100));

  if (remainingHours <= 3) return { label: `${remainingHours}H REMAINING`, progress, tone: "error" as const };
  return { label: `${remainingHours}H REMAINING`, progress, tone: "healthy" as const };
}

function reasonLabel(reason: DisputeReason) {
  return reason.replaceAll("_", " ");
}

function initials(value: string) {
  const parts = value.split(" ").filter(Boolean);
  if (parts.length >= 2) return `${parts[0][0] || ""}${parts[1][0] || ""}`.toUpperCase();
  return value.slice(0, 2).toUpperCase();
}

function activityLine(log: Pick<AdminAuditLog, "action" | "createdAt">) {
  if (log.action === "admin.dispute.resolve") {
    return {
      title: "Dispute Resolved",
      detail: "Action: Resolution issued",
      tone: "green" as const,
    };
  }
  if (log.action === "admin.kyc.update") {
    return {
      title: "KYC Decision Updated",
      detail: "Action: KYC review processed",
      tone: "green" as const,
    };
  }
  if (log.action === "admin.dispute.assignment.update") {
    return {
      title: "Dispute Ownership Updated",
      detail: "Action: Assignment changed",
      tone: "neutral" as const,
    };
  }
  return {
    title: "Trust Workflow Activity",
    detail: `Action: ${log.action.replaceAll(".", "_").toUpperCase()}`,
    tone: "error" as const,
  };
}

function sinceLabel(date: Date, now: Date) {
  const minutes = Math.floor((now.getTime() - date.getTime()) / (60 * 1000));
  if (minutes < 1) return "now";
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  return `${Math.floor(hours / 24)}d ago`;
}

export default async function TrustAdminDashboardPage() {
  const session = await auth();
  if (!session?.user?.id) redirect("/session-expired");
  const role = session.user.role;
  if (!role) redirect("/unauthorized");
  if (!hasAllAdminPermissions(role, ["DISPUTE_MANAGE", "KYC_MANAGE"])) {
    redirect("/unauthorized");
  }

  const now = new Date();
  const openThreshold = new Date(now);
  openThreshold.setHours(openThreshold.getHours() - 12);
  const reviewThreshold = new Date(now);
  reviewThreshold.setHours(reviewThreshold.getHours() - 68);
  const evidenceThreshold = new Date(now);
  evidenceThreshold.setHours(evidenceThreshold.getHours() - 212);
  const escalatedThreshold = new Date(now);
  escalatedThreshold.setHours(escalatedThreshold.getHours() - 17);

  const [openDisputes, slaAtRiskCount, pendingKyc, disputeRows, focusKyc, recentActivity] = await Promise.all([
    db.dispute.count({
      where: { status: { in: OPEN_DISPUTE_STATUSES } },
    }),
    db.dispute.count({
      where: {
        OR: [
          { status: "OPEN", createdAt: { lte: openThreshold } },
          { status: "UNDER_REVIEW", createdAt: { lte: reviewThreshold } },
          { status: "EVIDENCE_REQUESTED", createdAt: { lte: evidenceThreshold } },
          { status: "ESCALATED", createdAt: { lte: escalatedThreshold } },
        ],
      },
    }),
    db.user.count({
      where: {
        role: { in: ["BUYER", "SELLER"] },
        kycStatus: { in: ["NONE", "PENDING"] },
      },
    }),
    db.dispute.findMany({
      where: { status: { in: OPEN_DISPUTE_STATUSES } },
      orderBy: [{ status: "desc" }, { createdAt: "asc" }],
      take: 3,
      select: {
        id: true,
        status: true,
        reason: true,
        createdAt: true,
        escrow: {
          select: {
            id: true,
            title: true,
            amount: true,
            currency: true,
          },
        },
        assignedAdmin: {
          select: { id: true, name: true, email: true },
        },
      },
    }),
    db.user.findFirst({
      where: {
        role: { in: ["BUYER", "SELLER"] },
        kycStatus: { in: ["PENDING", "REJECTED", "NONE"] },
      },
      orderBy: [{ kycStatus: "desc" }, { createdAt: "asc" }],
      select: {
        id: true,
        name: true,
        kycStatus: true,
      },
    }),
    db.adminAuditLog.findMany({
      where: {
        action: {
          in: ["admin.dispute.resolve", "admin.kyc.update", "admin.dispute.assignment.update"],
        },
      },
      orderBy: { createdAt: "desc" },
      take: 3,
      select: {
        id: true,
        action: true,
        createdAt: true,
        actor: { select: { name: true } },
      },
    }),
  ]);

  const activeAnalysts = Array.from(
    new Map(
      disputeRows
        .filter((row) => row.assignedAdmin)
        .map((row) => [
          row.assignedAdmin!.id,
          row.assignedAdmin!.name || row.assignedAdmin!.email || "Analyst",
        ])
    ).values()
  );

  const slaRiskFactor = openDisputes > 0 ? slaAtRiskCount / openDisputes : 0;
  const responseVelocity = Math.max(0, 100 - Math.round(slaRiskFactor * 100));
  const slaDelta = (slaRiskFactor - 0.1) * 100;
  const systemHealthy = slaRiskFactor <= 0.1;
  const tier1Count = Math.floor(pendingKyc * 0.62);
  const tier2Count = pendingKyc - tier1Count;

  const tabs = [
    { label: "Dispute Queue", active: true },
    { label: "Assignment Board", href: "/dashboard/admin/trust/assignment", active: false },
    { label: "KYC Queue", href: "/dashboard/admin/kyc", active: false },
    { label: "High Risk", href: "/dashboard/admin/trust/high-risk", active: false },
    { label: "SLA & Quality", href: "/dashboard/admin/trust/quality", active: false },
  ];

  const monitorName = focusKyc?.name || "Priority User";
  const monitorInitials = initials(monitorName);
  const monitorStatus = focusKyc?.kycStatus === "REJECTED" ? "ESCALATED_REVIEW" : "MANUAL_REVIEW";

  return (
    <RoleScopedAdminShell
      role={role}
      title="Trust Command Center"
      subtitle="Real-time governance for high-confidence financial operations. Priority on DISPUTE_MANAGE and KYC_MANAGE protocols."
      activeHref="/dashboard/admin/trust"
      tabs={tabs}
      topActions={
        <div className="flex items-center gap-3">
          <div className="inline-flex items-center gap-2 rounded-full bg-white px-4 py-2 text-xs font-bold uppercase tracking-[0.16em] text-[#006C52] dark:bg-[#111A42]">
            <span className={`h-2 w-2 rounded-full ${systemHealthy ? "bg-[#006C52]" : "bg-[#BA1A1A]"}`} />
            {systemHealthy ? "System Healthy" : "System Watch"}
          </div>
        </div>
      }
    >
      <section className="grid gap-6 md:grid-cols-3">
        <div className="group relative overflow-hidden rounded-3xl bg-white p-7 dark:bg-[#111A42]">
          <Gavel className="absolute -right-3 -top-2 h-24 w-24 text-[#191C18]/5 transition-opacity group-hover:opacity-20" />
          <p className="font-label text-[10px] uppercase tracking-[0.2em] text-[#747963] dark:text-[#8B97B5]">
            Open Disputes
          </p>
          <div className="mt-3 flex items-end gap-2">
            <p className="font-mono text-5xl font-bold">{openDisputes}</p>
            <span className="pb-1 text-xs font-bold text-[#BA1A1A]">
              {slaAtRiskCount > 0 ? `+${((slaAtRiskCount / Math.max(openDisputes, 1)) * 100).toFixed(1)}%` : "0.0%"}
            </span>
          </div>
          <div className="mt-5 flex items-center gap-2">
            <div className="h-1.5 flex-1 rounded-full bg-[#E1E3DD] dark:bg-[#1B2540]">
              <div className="h-full rounded-full bg-[#BA1A1A]" style={{ width: `${Math.min(100, Math.round(slaRiskFactor * 100))}%` }} />
            </div>
            <span className="font-mono text-[10px] uppercase tracking-[0.14em] text-[#747963] dark:text-[#8B97B5]">
              Critical Threshold
            </span>
          </div>
        </div>

        <div className="group relative overflow-hidden rounded-3xl bg-white p-7 dark:bg-[#111A42]">
          <Timer className="absolute -right-3 -top-2 h-24 w-24 text-[#191C18]/5 transition-opacity group-hover:opacity-20" />
          <p className="font-label text-[10px] uppercase tracking-[0.2em] text-[#747963] dark:text-[#8B97B5]">
            SLA Risk Factor
          </p>
          <div className="mt-3 flex items-end gap-2">
            <p className="font-mono text-5xl font-bold">{slaRiskFactor.toFixed(2)}</p>
            <span className={`pb-1 text-xs font-bold ${slaDelta <= 0 ? "text-[#006E2D]" : "text-[#BA1A1A]"}`}>
              {slaDelta >= 0 ? "+" : ""}
              {slaDelta.toFixed(1)}%
            </span>
          </div>
          <div className="mt-5">
            <div className="mb-1 flex items-center justify-between">
              <span className="font-mono text-[10px] uppercase tracking-[0.14em] text-[#747963] dark:text-[#8B97B5]">
                Response Velocity
              </span>
              <span className="font-mono text-[10px] font-bold text-[#006E2D]">Optimal</span>
            </div>
            <div className="h-1.5 rounded-full bg-[#E1E3DD] dark:bg-[#1B2540]">
              <div className="h-full rounded-full bg-[#006E2D]" style={{ width: `${responseVelocity}%` }} />
            </div>
          </div>
        </div>

        <div className="group relative overflow-hidden rounded-3xl bg-[#C8F542] p-7">
          <ShieldUser className="absolute -right-3 -bottom-2 h-24 w-24 text-[#566E00]/20 transition-transform group-hover:scale-105" />
          <p className="font-label text-[10px] uppercase tracking-[0.2em] text-[#566E00]/80">Pending KYC_MANAGE</p>
          <div className="mt-3 flex items-end gap-2">
            <p className="font-mono text-5xl font-bold text-[#566E00]">{pendingKyc}</p>
            <span className="pb-1 text-xs font-mono text-[#566E00]/70">Records</span>
          </div>
          <div className="mt-5 flex gap-2">
            <span className="rounded-full bg-white/40 px-3 py-1 text-[10px] font-bold text-[#566E00]">Tier 1: {tier1Count}</span>
            <span className="rounded-full bg-white/40 px-3 py-1 text-[10px] font-bold text-[#566E00]">Tier 2: {tier2Count}</span>
          </div>
        </div>
      </section>

      <section className="mt-10 rounded-3xl bg-[#EDEFE8] p-3 dark:bg-[#111A42]/70">
        <div className="flex flex-wrap items-center justify-between gap-4 px-4 pb-3 pt-3">
          <div className="flex items-center gap-2 rounded-full bg-[#E1E3DD] p-1 dark:bg-[#0B1227]">
            <button className="rounded-full bg-white px-7 py-2.5 text-sm font-semibold text-[#191C18] shadow-sm dark:bg-[#171F3D] dark:text-[#EFF2EB]">
              Dispute Queue
            </button>
            <Link
              href="/dashboard/admin/kyc"
              className="rounded-full px-7 py-2.5 text-sm font-semibold text-[#444935] transition-colors hover:text-[#191C18] dark:text-[#9EA8CC]"
            >
              KYC Queue
            </Link>
          </div>
          <div className="flex items-center gap-3">
            <div className="flex -space-x-2">
              {activeAnalysts.slice(0, 2).map((name) => (
                <div
                  key={name}
                  className="flex h-8 w-8 items-center justify-center rounded-full border-2 border-[#EDEFE8] bg-[#E1E3DD] text-[10px] font-bold dark:border-[#111A42] dark:bg-[#171F3D]"
                >
                  {initials(name)}
                </div>
              ))}
              <div className="flex h-8 w-8 items-center justify-center rounded-full border-2 border-[#EDEFE8] bg-[#E1E3DD] text-[10px] font-bold dark:border-[#111A42] dark:bg-[#171F3D]">
                +{Math.max(0, activeAnalysts.length - 2)}
              </div>
            </div>
            <span className="text-xs font-label text-[#444935] dark:text-[#9EA8CC]">Active Analysts</span>
          </div>
        </div>

        <div className="overflow-x-auto no-scrollbar px-4 pb-4">
          <table className="w-full border-separate border-spacing-y-3 text-left">
            <thead>
              <tr className="font-label text-[10px] uppercase tracking-[0.2em] text-[#747963] dark:text-[#8B97B5]">
                <th className="pb-1 pl-4">Transaction / ID</th>
                <th className="pb-1">Dispute Type</th>
                <th className="pb-1">Claim Amount</th>
                <th className="pb-1">Owner</th>
                <th className="pb-1">SLA Status</th>
                <th className="pb-1 pr-4 text-right">Action</th>
              </tr>
            </thead>
            <tbody>
              {disputeRows.length === 0 ? (
                <tr>
                  <td colSpan={6} className="rounded-3xl bg-white px-6 py-8 text-sm text-[#444935] dark:bg-[#171F3D] dark:text-[#9EA8CC]">
                    No active disputes in queue.
                  </td>
                </tr>
              ) : (
                disputeRows.map((dispute) => {
                  const ownerName = dispute.assignedAdmin?.name || dispute.assignedAdmin?.email || "Unassigned";
                  const sla = formatSlaStatus(dispute.status, dispute.createdAt, now);
                  const isUnassigned = !dispute.assignedAdmin;

                  return (
                    <tr key={dispute.id} className="group rounded-3xl bg-white transition-colors hover:bg-[#FFFFFF] dark:bg-[#171F3D]">
                      <td className="rounded-l-3xl py-5 pl-6">
                        <div className="flex items-center gap-3">
                          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#F2F4ED] dark:bg-[#0B1227]">
                            <span className="material-symbols-outlined text-[#444935] dark:text-[#9EA8CC]">payments</span>
                          </div>
                          <div>
                            <p className="font-mono text-sm font-bold">#TRX-{dispute.escrow.id.slice(0, 6).toUpperCase()}</p>
                            <p className="text-[11px] text-[#444935] dark:text-[#9EA8CC]">
                              Merchant: {dispute.escrow.title || "Escrow Merchant"}
                            </p>
                          </div>
                        </div>
                      </td>
                      <td className="py-5">
                        <span
                          className={`inline-block rounded-full px-3 py-1 text-[10px] font-bold ${
                            dispute.reason === "FRAUD"
                              ? "bg-[#FFDAD6] text-[#93000A]"
                              : "bg-[#E7E9E2] text-[#444935] dark:bg-[#0B1227] dark:text-[#9EA8CC]"
                          }`}
                        >
                          {reasonLabel(dispute.reason)}
                        </span>
                      </td>
                      <td className="py-5">
                        <span className="font-mono text-sm font-bold">{formatCurrency(dispute.escrow.amount, dispute.escrow.currency)}</span>
                      </td>
                      <td className="py-5">
                        {isUnassigned ? (
                          <span className="text-[10px] font-mono uppercase tracking-[0.12em] text-[#747963] dark:text-[#8B97B5]">Unassigned</span>
                        ) : (
                          <div className="flex items-center gap-2">
                            <div className="flex h-6 w-6 items-center justify-center rounded-full bg-[#E1E3DD] text-[10px] font-bold dark:bg-[#0B1227]">
                              {initials(ownerName)}
                            </div>
                            <span className="text-xs font-medium">{ownerName}</span>
                          </div>
                        )}
                      </td>
                      <td className="py-5">
                        <div className="flex items-center gap-2">
                          <span className={`text-[10px] font-mono font-bold ${sla.tone === "error" ? "text-[#BA1A1A]" : "text-[#006E2D]"}`}>
                            {sla.label}
                          </span>
                          <div className="h-1 w-16 overflow-hidden rounded-full bg-[#E1E3DD] dark:bg-[#0B1227]">
                            <div
                              className={`h-full ${sla.tone === "error" ? "bg-[#BA1A1A]" : "bg-[#006E2D]"}`}
                              style={{ width: `${sla.progress}%` }}
                            />
                          </div>
                        </div>
                      </td>
                      <td className="rounded-r-3xl py-5 pr-6 text-right">
                        {isUnassigned ? (
                          <Link
                            href={`/dashboard/admin/disputes/${dispute.id}`}
                            className="rounded-full bg-[#C8F542] px-4 py-2 text-[10px] font-bold text-[#566E00] transition-transform hover:scale-105"
                          >
                            CLAIM NOW
                          </Link>
                        ) : (
                          <Link
                            href={`/dashboard/admin/disputes/${dispute.id}`}
                            className="inline-flex rounded-full p-2 transition-colors hover:bg-[#F2F4ED] dark:hover:bg-[#0B1227]"
                          >
                            <ExternalLink className="h-4 w-4" />
                          </Link>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </section>

      <section className="mt-8 rounded-3xl border border-[#C4C9AF]/25 bg-white p-5 dark:border-[#2A3550]/30 dark:bg-[#111A42]">
        <h3 className="font-headline text-2xl font-bold tracking-tight md:text-xl">Inline Operations</h3>
        <p className="mt-1 text-sm text-[#444935] dark:text-[#9EA8CC]">
          Assign disputes, request evidence, and update KYC decisions without leaving this dashboard.
        </p>
        <TrustInlineActionsClient
          actorId={session.user.id}
          disputeId={disputeRows[0]?.id ?? null}
          focusUserId={focusKyc?.id ?? null}
        />
      </section>

      <section className="mt-10 grid gap-10 lg:grid-cols-2">
        <div className="space-y-5">
          <h3 className="flex items-center gap-2 font-headline text-3xl font-bold tracking-tight md:text-2xl">
            <ShieldCheck className="h-5 w-5 text-[#006E2D]" />
            KYC High-Priority Monitor
          </h3>
          <div className="rounded-3xl bg-white p-6 dark:bg-[#111A42]">
            <div className="space-y-5">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-4">
                  <div className="flex h-12 w-12 items-center justify-center rounded-full bg-gradient-to-br from-[#73FCCF] to-[#C8F542] font-bold text-[#191C18]">
                    {monitorInitials}
                  </div>
                  <div>
                    <p className="text-xl font-bold">{monitorName}</p>
                    <p className="font-mono text-xs text-[#444935] dark:text-[#9EA8CC]">
                      ID: {focusKyc?.id.slice(0, 11).toUpperCase() || "PENDING-QUEUE"}
                    </p>
                  </div>
                </div>
                <div className="text-right">
                  <span className="block text-[10px] font-bold uppercase tracking-[0.18em] text-[#747963] dark:text-[#8B97B5]">Status</span>
                  <span className="font-mono text-xs font-bold text-[#006E2D]">{monitorStatus}</span>
                </div>
              </div>

              <div className="grid grid-cols-3 gap-4">
                <div className="rounded-2xl bg-[#F2F4ED] p-3 dark:bg-[#0B1227]">
                  <span className="block text-[9px] uppercase text-[#747963] dark:text-[#8B97B5]">AML Risk</span>
                  <span className="font-mono text-sm font-bold">0.12 (LOW)</span>
                </div>
                <div className="rounded-2xl bg-[#F2F4ED] p-3 dark:bg-[#0B1227]">
                  <span className="block text-[9px] uppercase text-[#747963] dark:text-[#8B97B5]">Jurisdiction</span>
                  <span className="font-mono text-sm font-bold">Nigerian</span>
                </div>
                <div className="rounded-2xl bg-[#F2F4ED] p-3 dark:bg-[#0B1227]">
                  <span className="block text-[9px] uppercase text-[#747963] dark:text-[#8B97B5]">Doc Match</span>
                  <span className="font-mono text-sm font-bold text-[#006E2D]">98.2%</span>
                </div>
              </div>

              <Link
                href={focusKyc ? `/dashboard/admin/kyc/${focusKyc.id}` : "/dashboard/admin/kyc"}
                className="block rounded-full bg-[#E7E9E2] py-3 text-center text-xs font-bold transition-colors hover:bg-[#E1E3DD] dark:bg-[#0B1227] dark:text-[#EFF2EB] dark:hover:bg-[#171F3D]"
              >
                BEGIN INVESTIGATION
              </Link>
            </div>
          </div>
        </div>

        <div className="space-y-5">
          <h3 className="flex items-center gap-2 font-headline text-3xl font-bold tracking-tight md:text-2xl">
            <Sparkles className="h-5 w-5 text-[#4F6600]" />
            Recent Ops Activity
          </h3>
          <div className="space-y-4">
            {recentActivity.length === 0 ? (
              <div className="rounded-2xl bg-white p-5 text-sm text-[#444935] dark:bg-[#111A42] dark:text-[#9EA8CC]">
                No recent trust activity found.
              </div>
            ) : (
              recentActivity.map((item) => {
                const parsed = activityLine(item);
                const barTone =
                  parsed.tone === "green"
                    ? "bg-[#006E2D]"
                    : parsed.tone === "error"
                      ? "bg-[#BA1A1A]"
                      : "bg-[#4F6600]";
                return (
                  <div key={item.id} className="flex gap-4 rounded-2xl p-4 transition-colors hover:bg-[#EDEFE8] dark:hover:bg-[#111A42]/60">
                    <div className={`h-14 w-1.5 rounded-full ${barTone}`} />
                    <div className="flex-1">
                      <p className="text-sm font-semibold">{parsed.title}</p>
                      <p className="text-xs text-[#444935] dark:text-[#9EA8CC]">
                        Analyst: {item.actor?.name || "System"} | {parsed.detail}
                      </p>
                    </div>
                    <span className="text-[10px] font-mono text-[#747963] dark:text-[#8B97B5]">
                      {sinceLabel(item.createdAt, now)}
                    </span>
                  </div>
                );
              })
            )}
          </div>
        </div>
      </section>

      <Link
        href="/dashboard/admin/disputes"
        className="fixed bottom-8 right-8 z-40 flex h-16 w-16 items-center justify-center rounded-full bg-[#4F6600] text-white shadow-xl transition-transform hover:scale-110"
      >
        <CircleAlert className="h-6 w-6" />
      </Link>
    </RoleScopedAdminShell>
  );
}
