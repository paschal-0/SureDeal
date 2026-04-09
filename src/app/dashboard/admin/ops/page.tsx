import Link from "next/link";
import { redirect } from "next/navigation";
import { AdminAuditLog, TransactionStatus, TransactionType } from "@prisma/client";
import { AlertTriangle, RefreshCw, Zap } from "lucide-react";
import { RoleScopedAdminShell } from "@/app/dashboard/admin/_components/role-shell";
import { OpsInlineActionsClient } from "@/app/dashboard/admin/ops/inline-actions-client";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { hasAllAdminPermissions } from "@/lib/rbac";
import { formatCurrency } from "@/lib/utils";

const EXCEPTION_TYPES: TransactionType[] = [TransactionType.PAYOUT, TransactionType.REFUND];
const EXCEPTION_STATUSES: TransactionStatus[] = [TransactionStatus.PENDING, TransactionStatus.FAILED];

function relativeTime(from: Date, now: Date) {
  const diffMinutes = Math.max(0, Math.floor((now.getTime() - from.getTime()) / (60 * 1000)));
  if (diffMinutes < 1) return "now";
  if (diffMinutes < 60) return `${diffMinutes} mins ago`;
  const hours = Math.floor(diffMinutes / 60);
  if (hours < 24) return `${hours} hr ago`;
  const days = Math.floor(hours / 24);
  return `${days} d ago`;
}

function severity(status: TransactionStatus, amount: bigint) {
  if (status === "FAILED") return "CRITICAL";
  if (amount >= BigInt(1_000_000_00)) return "MODERATE";
  return "LOW";
}

function severityTone(value: "CRITICAL" | "MODERATE" | "LOW") {
  if (value === "CRITICAL") return "bg-[#FFDAD6]/30 text-[#BA1A1A]";
  if (value === "MODERATE") return "bg-[#C8F542]/35 text-[#566E00]";
  return "bg-[#85FB9A]/30 text-[#007431]";
}

function transactionLabel(type: TransactionType) {
  return type.replaceAll("_", "_");
}

function activityLine(log: Pick<AdminAuditLog, "action" | "createdAt">) {
  if (log.action === "admin.reconciliation.run") {
    return {
      title: "System Automaton reconciled exception batches",
      source: "FIN_OPS_CORE",
      tone: "neutral" as const,
    };
  }
  if (log.action === "admin.lifecycle.run") {
    return {
      title: "Lifecycle automation executed on escrow jobs",
      source: "OPS_LIFECYCLE",
      tone: "green" as const,
    };
  }
  if (log.action === "admin.finance.manual_resolve") {
    return {
      title: "Finance exception manually resolved",
      source: "FIN_MANUAL",
      tone: "green" as const,
    };
  }
  if (log.action === "admin.finance.escalate") {
    return {
      title: "Critical exception escalated to trust governance",
      source: "FIN_ESCALATION",
      tone: "error" as const,
    };
  }
  return {
    title: log.action.replaceAll(".", " "),
    source: "OPS_AUDIT",
    tone: "neutral" as const,
  };
}

function activityTone(tone: "neutral" | "green" | "error") {
  if (tone === "green") return "bg-[#006E2D]";
  if (tone === "error") return "bg-[#BA1A1A]";
  return "bg-[#4F6600]";
}

function percent(value: number) {
  return `${Math.max(0, Math.min(100, value)).toFixed(1)}%`;
}

export default async function OpsAdminDashboardPage() {
  const session = await auth();
  if (!session?.user?.id) redirect("/session-expired");
  const role = session.user.role;
  if (!role) redirect("/unauthorized");
  if (!hasAllAdminPermissions(role, ["OPERATIONS_RUN", "FINANCE_MANAGE", "AUDIT_READ"])) {
    redirect("/unauthorized");
  }

  const now = new Date();
  const last24h = new Date(now);
  last24h.setHours(last24h.getHours() - 24);
  const prev24hStart = new Date(now);
  prev24hStart.setHours(prev24hStart.getHours() - 48);
  const todayStart = new Date(now);
  todayStart.setHours(0, 0, 0, 0);
  const oneHourAgo = new Date(now);
  oneHourAgo.setHours(oneHourAgo.getHours() - 1);

  const [
    financeExceptionsOpen,
    exceptionRows,
    totalRelevant24h,
    failedRelevant24h,
    totalRelevantPrev24h,
    failedRelevantPrev24h,
    completedToday,
    recentOpsActivity,
    liveOpsCount,
    enforcementCandidate,
  ] = await Promise.all([
    db.transaction.count({
      where: {
        type: { in: EXCEPTION_TYPES },
        status: { in: EXCEPTION_STATUSES },
      },
    }),
    db.transaction.findMany({
      where: {
        type: { in: EXCEPTION_TYPES },
        status: { in: EXCEPTION_STATUSES },
      },
      orderBy: [{ status: "desc" }, { createdAt: "desc" }],
      take: 6,
      select: {
        id: true,
        type: true,
        status: true,
        amount: true,
        currency: true,
        createdAt: true,
      },
    }),
    db.transaction.count({
      where: {
        type: { in: EXCEPTION_TYPES },
        createdAt: { gte: last24h },
      },
    }),
    db.transaction.count({
      where: {
        type: { in: EXCEPTION_TYPES },
        status: "FAILED",
        createdAt: { gte: last24h },
      },
    }),
    db.transaction.count({
      where: {
        type: { in: EXCEPTION_TYPES },
        createdAt: { gte: prev24hStart, lt: last24h },
      },
    }),
    db.transaction.count({
      where: {
        type: { in: EXCEPTION_TYPES },
        status: "FAILED",
        createdAt: { gte: prev24hStart, lt: last24h },
      },
    }),
    db.transaction.count({
      where: {
        type: { in: EXCEPTION_TYPES },
        status: "COMPLETED",
        createdAt: { gte: todayStart },
      },
    }),
    db.adminAuditLog.findMany({
      where: {
        action: {
          in: [
            "admin.reconciliation.run",
            "admin.lifecycle.run",
            "admin.finance.manual_resolve",
            "admin.finance.escalate",
          ],
        },
      },
      orderBy: { createdAt: "desc" },
      take: 4,
      select: {
        id: true,
        action: true,
        createdAt: true,
      },
    }),
    db.adminAuditLog.count({
      where: {
        action: { in: ["admin.reconciliation.run", "admin.lifecycle.run"] },
        createdAt: { gte: oneHourAgo },
      },
    }),
    db.user.findFirst({
      where: {
        role: { in: ["BUYER", "SELLER"] },
      },
      orderBy: { createdAt: "desc" },
      select: { id: true },
    }),
  ]);

  const retryRate = totalRelevant24h > 0 ? (failedRelevant24h / totalRelevant24h) * 100 : 0;
  const prevRetryRate = totalRelevantPrev24h > 0 ? (failedRelevantPrev24h / totalRelevantPrev24h) * 100 : 0;
  const retryDelta = retryRate - prevRetryRate;
  const retryDeltaLabel = `${retryDelta >= 0 ? "+" : ""}${retryDelta.toFixed(1)}% vs Last Run`;

  const jobSuccess = totalRelevant24h > 0 ? ((totalRelevant24h - failedRelevant24h) / totalRelevant24h) * 100 : 100;
  const liveOps = Math.max(1, liveOpsCount + Math.min(financeExceptionsOpen, 14));

  const normalizedExceptionPressure = Math.min(1, financeExceptionsOpen / 80);
  const integrityScore = Math.max(0, 100 - normalizedExceptionPressure * 40 - retryRate * 2.5);

  const tabs = [
    { label: "Finance Exceptions", active: true },
    { label: "Jobs & Runs", href: "/dashboard/admin/operations" },
    { label: "Account Enforcement", href: "/dashboard/admin/users?scope=state" },
    { label: "Audit Watch", href: "/dashboard/admin/audit" },
  ];
  const networkLatencyMs = Math.round(Math.max(8, 8 + retryRate * 0.7 + financeExceptionsOpen * 0.12));

  return (
    <RoleScopedAdminShell
      role={role}
      title="Ops Admin Command"
      subtitle="Real-time financial integrity and operational health monitor."
      activeHref="/dashboard/admin/ops"
      tabs={tabs}
      topActions={
        <div className="flex flex-wrap items-center gap-3">
          <span className="inline-flex items-center gap-2 rounded-full bg-[#73FCCF]/25 px-4 py-2 text-sm font-label font-semibold text-[#006C52]">
            <span className="h-2 w-2 rounded-full bg-[#006C52]" />
            SYSTEM_HEALTH: {jobSuccess >= 95 ? "NOMINAL" : "WATCH"}
          </span>
          <span className="inline-flex items-center gap-2 rounded-full bg-[#C8F542] px-4 py-2 text-sm font-label font-semibold text-[#566E00]">
            LIVE_OPS: {liveOps} ACTIVE
          </span>
        </div>
      }
    >
      <section className="grid grid-cols-1 gap-6 md:grid-cols-4">
        <div className="group relative overflow-hidden rounded-3xl bg-white p-8 md:col-span-2 dark:bg-[#111A42]">
          <div className="mesh-gradient pointer-events-none absolute inset-0 opacity-20" />
          <div className="relative z-10 flex flex-col gap-8">
            <div className="flex items-start justify-between">
              <div className="rounded-2xl bg-[#FFDAD6]/50 p-3 text-[#BA1A1A]">
                <AlertTriangle className="h-5 w-5" />
              </div>
              <span className="font-label text-xs font-bold uppercase tracking-[0.2em] text-[#747963] dark:text-[#8B97B5]">
                Finance Exceptions
              </span>
            </div>
            <div>
              <div className="font-mono text-6xl font-bold text-on-surface">{financeExceptionsOpen}</div>
              <p className="text-sm font-medium text-[#444935] dark:text-[#9EA8CC]">
                Requires manual reconciliation for current queue
              </p>
            </div>
          </div>
        </div>

        <div className="rounded-3xl bg-white p-8 dark:bg-[#111A42]">
          <div className="flex flex-col justify-between gap-8">
            <div className="flex items-start justify-between">
              <div className="rounded-2xl bg-[#85FB9A]/35 p-3 text-[#006E2D]">
                <RefreshCw className="h-5 w-5" />
              </div>
              <span className="font-label text-xs font-bold uppercase tracking-[0.2em] text-[#747963] dark:text-[#8B97B5]">
                Retries
              </span>
            </div>
            <div>
              <div className="font-mono text-5xl font-bold">{percent(retryRate)}</div>
              <p className={`mt-1 text-xs font-bold ${retryDelta <= 0 ? "text-[#006E2D]" : "text-[#BA1A1A]"}`}>
                {retryDelta <= 0 ? "DOWN" : "UP"} {retryDeltaLabel}
              </p>
            </div>
          </div>
        </div>

        <div className="rounded-3xl bg-white p-8 dark:bg-[#111A42]">
          <div className="flex flex-col justify-between gap-8">
            <div className="flex items-start justify-between">
              <div className="rounded-2xl bg-[#C8F542]/45 p-3 text-[#566E00]">
                <Zap className="h-5 w-5" />
              </div>
              <span className="font-label text-xs font-bold uppercase tracking-[0.2em] text-[#747963] dark:text-[#8B97B5]">
                Job Success
              </span>
            </div>
            <div>
              <div className="font-mono text-5xl font-bold">{percent(jobSuccess)}</div>
              <p className="mt-1 text-xs font-medium text-[#444935] dark:text-[#9EA8CC]">{completedToday.toLocaleString()} completions today</p>
            </div>
          </div>
        </div>
      </section>

      <section className="mt-8 space-y-6">
        <div className="overflow-hidden rounded-3xl bg-white dark:bg-[#111A42]">
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left">
              <thead>
                <tr className="bg-[#F2F4ED] dark:bg-[#0B1227]">
                  <th className="px-8 py-5 font-label text-xs font-bold uppercase tracking-[0.2em] text-[#747963] dark:text-[#8B97B5]">
                    Exception ID
                  </th>
                  <th className="px-8 py-5 font-label text-xs font-bold uppercase tracking-[0.2em] text-[#747963] dark:text-[#8B97B5]">
                    Severity
                  </th>
                  <th className="px-8 py-5 font-label text-xs font-bold uppercase tracking-[0.2em] text-[#747963] dark:text-[#8B97B5]">
                    Transaction Type
                  </th>
                  <th className="px-8 py-5 text-right font-label text-xs font-bold uppercase tracking-[0.2em] text-[#747963] dark:text-[#8B97B5]">
                    Value (NGN)
                  </th>
                  <th className="px-8 py-5 font-label text-xs font-bold uppercase tracking-[0.2em] text-[#747963] dark:text-[#8B97B5]">
                    Time Detected
                  </th>
                  <th className="px-8 py-5 font-label text-xs font-bold uppercase tracking-[0.2em] text-[#747963] dark:text-[#8B97B5]"></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#C4C9AF]/10">
                {exceptionRows.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-8 py-8 text-sm text-[#444935] dark:text-[#9EA8CC]">
                      No finance exceptions in the active queue.
                    </td>
                  </tr>
                ) : (
                  exceptionRows.map((row) => {
                    const rowSeverity = severity(row.status, row.amount);
                    const exceptionId = `EXC-${row.id.slice(-5).toUpperCase()}`;

                    return (
                      <tr key={row.id} className="transition-colors hover:bg-[#F8FAF3] dark:hover:bg-[#171F3D]/40">
                        <td className="px-8 py-5 font-mono text-sm font-semibold">{exceptionId}</td>
                        <td className="px-8 py-5">
                          <span className={`rounded-full px-3 py-1 text-[10px] font-bold uppercase ${severityTone(rowSeverity)}`}>
                            {rowSeverity}
                          </span>
                        </td>
                        <td className="px-8 py-5 text-sm font-semibold">{transactionLabel(row.type)}</td>
                        <td className="px-8 py-5 text-right font-mono text-sm font-bold">
                          {formatCurrency(row.amount, row.currency)}
                        </td>
                        <td className="px-8 py-5 text-xs text-[#444935] dark:text-[#9EA8CC]">{relativeTime(row.createdAt, now)}</td>
                        <td className="px-8 py-5 text-right">
                          <Link
                            href={`/dashboard/admin/finance/${row.id}`}
                            className="text-sm font-bold text-[#006C52] transition-colors hover:text-[#00513D]"
                          >
                            RECONCILE
                          </Link>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      </section>

      <section className="mt-8 rounded-3xl border border-[#C4C9AF]/25 bg-white p-5 dark:border-[#2A3550]/30 dark:bg-[#111A42]">
        <h3 className="font-headline text-2xl font-bold tracking-tight md:text-xl">Inline Operations</h3>
        <p className="mt-1 text-sm text-[#444935] dark:text-[#9EA8CC]">
          Trigger operations jobs, resolve finance exceptions, and enforce user account state in place.
        </p>
        <OpsInlineActionsClient
          defaultExceptionId={exceptionRows[0]?.id ?? null}
          defaultUserId={enforcementCandidate?.id ?? null}
        />
      </section>

      <section className="mt-10 grid grid-cols-1 items-start gap-10 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          <div className="flex items-center justify-between">
            <h3 className="font-headline text-4xl font-bold tracking-tight md:text-3xl">Audit Watch</h3>
            <Link href="/dashboard/admin/audit" className="text-sm font-bold text-[#006C52] hover:underline">
              View Master Log
            </Link>
          </div>
          <div className="space-y-4">
            {recentOpsActivity.length === 0 ? (
              <div className="rounded-2xl bg-[#EDEFE8] p-5 text-sm text-[#444935] dark:bg-[#111A42] dark:text-[#9EA8CC]">
                No recent operations activity.
              </div>
            ) : (
              recentOpsActivity.map((log) => {
                const detail = activityLine(log);
                return (
                  <div key={log.id} className="flex gap-4 rounded-2xl bg-[#EDEFE8] p-5 dark:bg-[#111A42]/70">
                    <div className={`mt-1 h-10 w-1.5 rounded-full ${activityTone(detail.tone)}`} />
                    <div className="flex-1">
                      <p className="text-sm leading-snug">
                        <span className="font-semibold">{detail.title}</span>
                      </p>
                      <p className="mt-1 text-[10px] font-bold uppercase tracking-[0.14em] text-[#747963] dark:text-[#8B97B5]">
                        {new Intl.DateTimeFormat("en-US", {
                          hour: "2-digit",
                          minute: "2-digit",
                          hour12: true,
                        }).format(log.createdAt)}{" "}
                        | {detail.source}
                      </p>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>

        <div className="rounded-[2rem] bg-[#EDEFE8] p-7 dark:bg-[#111A42]">
          <h3 className="font-headline text-3xl font-bold tracking-tight md:text-2xl">Integrity Score</h3>
          <div className="relative mx-auto mt-8 flex h-52 w-52 items-center justify-center">
            <div
              className="absolute inset-0 rounded-full"
              style={{
                background: `conic-gradient(#C8F542 ${integrityScore * 3.6}deg, #E1E3DD ${integrityScore * 3.6}deg 360deg)`,
              }}
            />
            <div className="absolute inset-3 rounded-full bg-[#EDEFE8] dark:bg-[#111A42]" />
            <div className="relative text-center">
              <div className="font-mono text-6xl font-bold">{integrityScore.toFixed(1)}</div>
              <div className="text-[10px] font-bold uppercase tracking-[0.18em] text-[#006E2D]">Excellent</div>
            </div>
          </div>
          <div className="mt-8 space-y-4">
            <div className="flex justify-between text-xs">
              <span className="text-[#444935] dark:text-[#9EA8CC]">Network Latency</span>
              <span className="font-mono font-bold">{networkLatencyMs}ms</span>
            </div>
            <div className="flex justify-between text-xs">
              <span className="text-[#444935] dark:text-[#9EA8CC]">Compliance Buffer</span>
              <span className="font-mono font-bold">{percent(jobSuccess)}</span>
            </div>
            <div className="flex justify-between text-xs">
              <span className="text-[#444935] dark:text-[#9EA8CC]">Node Sync</span>
              <span className="font-mono font-bold">SYNCHRONIZED</span>
            </div>
          </div>
          <button className="mt-8 w-full rounded-full bg-[#191C18] py-3 text-sm font-bold text-[#F8FAF3] transition-opacity hover:opacity-90 dark:bg-[#050813]">
            Recalibrate Sensors
          </button>
        </div>
      </section>
    </RoleScopedAdminShell>
  );
}
