import Link from "next/link";
import { redirect } from "next/navigation";
import { DisputeReason, DisputeStatus, Prisma } from "@prisma/client";
import { RoleScopedAdminShell } from "@/app/dashboard/admin/_components/role-shell";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { hasAdminPermission } from "@/lib/rbac";

const OPEN_STATUSES: DisputeStatus[] = ["OPEN", "UNDER_REVIEW", "EVIDENCE_REQUESTED", "ESCALATED"];
const REASONS: DisputeReason[] = [
  "NON_DELIVERY",
  "NOT_AS_DESCRIBED",
  "DAMAGED",
  "FRAUD",
  "CHARGEBACK",
  "OTHER",
];

type TeamFilter = "ALL" | "TRUST" | "SUPER";

function average(values: number[]) {
  if (values.length === 0) return 0;
  return values.reduce((sum, value) => sum + value, 0) / values.length;
}

function asJsonRecord(value: Prisma.JsonValue | null | undefined) {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return {} as Record<string, unknown>;
  }
  return value as Record<string, unknown>;
}

export default async function TrustSlaQualityPage({
  searchParams,
}: {
  searchParams: Promise<{ reviewer?: string; reason?: string; days?: string; team?: string }>;
}) {
  const session = await auth();
  if (!session?.user?.id) redirect("/session-expired");
  const role = session.user.role;
  if (!role) redirect("/unauthorized");
  if (!hasAdminPermission(role, "DISPUTE_MANAGE")) redirect("/unauthorized");

  const params = await searchParams;
  const now = new Date();
  const nowTs = now.getTime();
  const daysRaw = Number.parseInt(params.days || "30", 10);
  const days = Number.isFinite(daysRaw) && daysRaw > 0 && daysRaw <= 180 ? daysRaw : 30;
  const since = new Date(nowTs - days * 24 * 60 * 60 * 1000);

  const teamFilter: TeamFilter =
    params.team === "TRUST" || params.team === "SUPER" ? (params.team as TeamFilter) : "ALL";
  const reasonFilter = REASONS.includes(params.reason as DisputeReason)
    ? (params.reason as DisputeReason)
    : null;
  const reviewerFilter = params.reviewer?.trim() || null;

  const where: Prisma.DisputeWhereInput = {
    createdAt: { gte: since },
    ...(reasonFilter ? { reason: reasonFilter } : {}),
    ...(reviewerFilter ? { assignedAdminId: reviewerFilter } : {}),
    ...(teamFilter === "TRUST"
      ? { assignedAdmin: { role: "TRUST_ADMIN" } }
      : teamFilter === "SUPER"
        ? { assignedAdmin: { role: { in: ["SUPER_ADMIN", "ADMIN"] } } }
        : {}),
  };

  const [disputes, reviewers, criticalIdleCases] = await Promise.all([
    db.dispute.findMany({
      where,
      include: {
        assignedAdmin: { select: { id: true, name: true, email: true, role: true } },
      },
      orderBy: { createdAt: "desc" },
    }),
    db.user.findMany({
      where: {
        role: { in: ["TRUST_ADMIN", "SUPER_ADMIN", "ADMIN"] },
        accountState: "ACTIVE",
      },
      select: { id: true, name: true, email: true, role: true },
      orderBy: [{ role: "asc" }, { createdAt: "asc" }],
    }),
    db.dispute.findMany({
      where: {
        status: { in: OPEN_STATUSES },
        priority: "CRITICAL",
        updatedAt: { lte: new Date(nowTs - 4 * 60 * 60 * 1000) },
      },
      select: {
        id: true,
        updatedAt: true,
        reason: true,
        assignedAdmin: { select: { name: true, email: true } },
      },
      orderBy: { updatedAt: "asc" },
      take: 12,
    }),
  ]);

  const resolved = disputes.filter((dispute) =>
    ["RESOLVED_BUYER", "RESOLVED_SELLER", "CLOSED"].includes(dispute.status)
  );

  const firstResponseHours = disputes
    .filter((dispute) => dispute.firstAdminResponseAt)
    .map(
      (dispute) =>
        (dispute.firstAdminResponseAt!.getTime() - dispute.createdAt.getTime()) /
        (60 * 60 * 1000)
    );

  const finalResolutionHours = resolved
    .filter((dispute) => dispute.resolvedAt)
    .map(
      (dispute) =>
        (dispute.resolvedAt!.getTime() - dispute.createdAt.getTime()) / (60 * 60 * 1000)
    );

  const evidenceResponseHours = disputes
    .filter((dispute) => dispute.evidenceDueAt && dispute.lastPartyResponseAt)
    .map((dispute) => {
      const requestStartedAt = dispute.evidenceDueAt!.getTime() - 48 * 60 * 60 * 1000;
      return (dispute.lastPartyResponseAt!.getTime() - requestStartedAt) / (60 * 60 * 1000);
    })
    .filter((hours) => Number.isFinite(hours) && hours >= 0);

  const slaBreaches = disputes.filter((dispute) => {
    if (!OPEN_STATUSES.includes(dispute.status)) return false;
    const dueAt =
      dispute.status === "OPEN"
        ? dispute.firstResponseDueAt || dispute.resolutionDueAt
        : dispute.status === "EVIDENCE_REQUESTED"
          ? dispute.evidenceDueAt || dispute.resolutionDueAt
          : dispute.resolutionDueAt;
    return dueAt ? dueAt.getTime() < nowTs : false;
  });

  const reopenRate =
    resolved.length > 0
      ? (resolved.filter((dispute) => dispute.reopenedCount > 0).length / resolved.length) * 100
      : 0;
  const decisionReversalRate =
    resolved.length > 0
      ? (resolved.filter((dispute) => dispute.reopenedCount > 0).length / resolved.length) * 100
      : 0;

  const refundResolved = resolved.filter((dispute) => dispute.status === "RESOLVED_BUYER");
  const refundAccurate = refundResolved.filter(
    (dispute) => dispute.adminDecision === "REFUND_TO_BUYER"
  ).length;
  const refundAccuracyRate =
    refundResolved.length > 0 ? (refundAccurate / refundResolved.length) * 100 : 100;

  const overrideCount = resolved.filter((dispute) => {
    const metadata = asJsonRecord(dispute.metadata);
    const matrix = asJsonRecord(metadata.decisionMatrix as Prisma.JsonValue);
    return matrix.override === true;
  }).length;
  const overrideRate = resolved.length > 0 ? (overrideCount / resolved.length) * 100 : 0;

  const highRiskVolume = disputes.filter(
    (dispute) =>
      dispute.riskLevel === "HIGH" ||
      dispute.riskLevel === "CRITICAL" ||
      dispute.priority === "HIGH" ||
      dispute.priority === "CRITICAL"
  ).length;

  const backlog = disputes.filter((dispute) => OPEN_STATUSES.includes(dispute.status));
  const agingBuckets = {
    under24h: backlog.filter((dispute) => nowTs - dispute.createdAt.getTime() < 24 * 60 * 60 * 1000)
      .length,
    from24to72h: backlog.filter((dispute) => {
      const age = nowTs - dispute.createdAt.getTime();
      return age >= 24 * 60 * 60 * 1000 && age < 72 * 60 * 60 * 1000;
    }).length,
    over72h: backlog.filter((dispute) => nowTs - dispute.createdAt.getTime() >= 72 * 60 * 60 * 1000)
      .length,
  };
  const unresolvedCritical = backlog.filter((dispute) => dispute.priority === "CRITICAL").length;

  const tabs = [
    { label: "Trust Command", href: "/dashboard/admin/trust" },
    { label: "Assignment Board", href: "/dashboard/admin/trust/assignment" },
    { label: "High-Risk Queue", href: "/dashboard/admin/trust/high-risk" },
    { label: "SLA & Quality", active: true },
  ];

  return (
    <RoleScopedAdminShell
      role={role}
      title="Trust SLA + Decision Quality"
      subtitle="Operational visibility for response speed, decision consistency, and high-risk backlog health."
      activeHref="/dashboard/admin/trust/quality"
      tabs={tabs}
    >
      <div className="space-y-5">
        <form method="GET" className="grid gap-3 rounded-3xl bg-white p-4 dark:bg-[#111A42] md:grid-cols-4">
          <select
            name="reviewer"
            defaultValue={reviewerFilter || ""}
            className="rounded-xl border border-[#C4C9AF] bg-[#F8FAF3] px-3 py-2 text-sm dark:border-[#2A3550]/30 dark:bg-[#050813]"
          >
            <option value="">All reviewers</option>
            {reviewers.map((reviewer) => (
              <option key={reviewer.id} value={reviewer.id}>
                {reviewer.name || reviewer.email} ({reviewer.role.replaceAll("_", " ")})
              </option>
            ))}
          </select>

          <select
            name="team"
            defaultValue={teamFilter}
            className="rounded-xl border border-[#C4C9AF] bg-[#F8FAF3] px-3 py-2 text-sm dark:border-[#2A3550]/30 dark:bg-[#050813]"
          >
            <option value="ALL">All teams</option>
            <option value="TRUST">Trust Admin team</option>
            <option value="SUPER">Super Admin team</option>
          </select>

          <select
            name="reason"
            defaultValue={reasonFilter || ""}
            className="rounded-xl border border-[#C4C9AF] bg-[#F8FAF3] px-3 py-2 text-sm dark:border-[#2A3550]/30 dark:bg-[#050813]"
          >
            <option value="">All case types</option>
            {REASONS.map((reason) => (
              <option key={reason} value={reason}>
                {reason.replaceAll("_", " ")}
              </option>
            ))}
          </select>

          <div className="flex gap-2">
            <input
              type="number"
              min={1}
              max={180}
              name="days"
              defaultValue={days}
              className="w-full rounded-xl border border-[#C4C9AF] bg-[#F8FAF3] px-3 py-2 text-sm dark:border-[#2A3550]/30 dark:bg-[#050813]"
            />
            <button
              type="submit"
              className="rounded-xl bg-[#C8F542] px-4 py-2 text-xs font-bold uppercase tracking-[0.12em] text-[#566E00]"
            >
              Apply
            </button>
          </div>
        </form>

        <section className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
          <MetricCard label="First Response" value={`${average(firstResponseHours).toFixed(1)}h`} sub="Average" />
          <MetricCard label="Evidence Response" value={`${average(evidenceResponseHours).toFixed(1)}h`} sub="Average" />
          <MetricCard label="Final Resolution" value={`${average(finalResolutionHours).toFixed(1)}h`} sub="Average" />
          <MetricCard
            label="SLA Breach Rate"
            value={`${disputes.length ? ((slaBreaches.length / disputes.length) * 100).toFixed(1) : "0.0"}%`}
            sub={`${slaBreaches.length} cases`}
            tone="danger"
          />
        </section>

        <section className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
          <MetricCard label="Reopen Rate" value={`${reopenRate.toFixed(1)}%`} sub="Resolved cases" />
          <MetricCard label="Decision Reversal" value={`${decisionReversalRate.toFixed(1)}%`} sub="Resolved cases" />
          <MetricCard label="Refund Accuracy" value={`${refundAccuracyRate.toFixed(1)}%`} sub="Buyer decisions" />
          <MetricCard label="Override Rate" value={`${overrideRate.toFixed(1)}%`} sub="Policy overrides" tone="warning" />
        </section>

        <section className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
          <MetricCard label="High-Risk Volume" value={`${highRiskVolume}`} sub={`Last ${days} days`} />
          <MetricCard label="Backlog <24h" value={`${agingBuckets.under24h}`} sub="Open disputes" />
          <MetricCard label="Backlog 24-72h" value={`${agingBuckets.from24to72h}`} sub="Open disputes" tone="warning" />
          <MetricCard label="Backlog >72h" value={`${agingBuckets.over72h}`} sub={`Critical open: ${unresolvedCritical}`} tone="danger" />
        </section>

        <section className="rounded-3xl border border-[#C4C9AF]/40 bg-white p-4 dark:border-[#2A3550]/30 dark:bg-[#111A42]">
          <div className="flex items-center justify-between">
            <h3 className="text-lg font-bold">Breach Alerts</h3>
            <Link
              href="/dashboard/admin/trust/high-risk"
              className="text-xs font-bold uppercase tracking-[0.12em] text-[#006C52]"
            >
              Open Queue
            </Link>
          </div>
          <div className="mt-3 space-y-2">
            {criticalIdleCases.length === 0 ? (
              <p className="text-sm text-[#444935] dark:text-[#9EA8CC]">No critical idle breaches.</p>
            ) : (
              criticalIdleCases.map((item) => (
                <div key={item.id} className="rounded-xl bg-[#FFDAD6] px-3 py-2 text-xs text-[#93000A]">
                  #{item.id.slice(0, 8)} | {item.reason.replaceAll("_", " ")} | idle since {item.updatedAt.toLocaleString()} | owner {item.assignedAdmin?.name || item.assignedAdmin?.email || "Unassigned"}
                </div>
              ))
            )}
          </div>
        </section>
      </div>
    </RoleScopedAdminShell>
  );
}

function MetricCard({
  label,
  value,
  sub,
  tone = "neutral",
}: {
  label: string;
  value: string;
  sub: string;
  tone?: "neutral" | "warning" | "danger";
}) {
  const toneClass =
    tone === "danger"
      ? "text-[#93000A]"
      : tone === "warning"
        ? "text-[#7A4A00]"
        : "text-[#191C18] dark:text-[#EFF2EB]";

  return (
    <article className="rounded-3xl bg-white p-4 dark:bg-[#111A42]">
      <p className="text-[10px] font-bold uppercase tracking-[0.16em] text-[#747963] dark:text-[#8B97B5]">{label}</p>
      <p className={`mt-2 text-3xl font-black ${toneClass}`}>{value}</p>
      <p className="mt-1 text-xs text-[#444935] dark:text-[#9EA8CC]">{sub}</p>
    </article>
  );
}
