import { DisputeStatus, EscrowStatus } from "@prisma/client";
import { db } from "./db";

type GateSeverity = "critical" | "high";
type GateStatus = "pass" | "fail" | "unknown";
type LaunchDecision = "GO" | "CONDITIONAL_GO" | "NO_GO";

interface GateInput {
  id: string;
  title: string;
  severity: GateSeverity;
  target: string;
  value: string;
  status: GateStatus;
  details?: string;
}

export type LaunchReadinessGate = GateInput;

export interface LaunchReadinessMetrics {
  lookbackDays: number;
  windowStartIso: string;
  asOfIso: string;
  totalEscrowsCreated: number;
  fundedEscrowsCreated: number;
  settledOrRefundedEscrowsCreated: number;
  disputedEscrowsCreated: number;
  activationRate: number | null;
  fundedToResolutionRate: number | null;
  disputeRate: number | null;
  repeatUsageRate60d: number | null;
  disputeFirstResponseP95Hours: number | null;
  disputeResolutionP90Hours: number | null;
  openDisputeAgeP95Hours: number | null;
  unresolvedWebhookFailuresOlderThan24h: number;
  staleReceivedWebhookEventsOlderThan15m: number;
  reconciliationRunsLast24h: number;
  lifecycleRunsLast24h: number;
}

export interface LaunchReadinessReport {
  decision: LaunchDecision;
  summary: {
    criticalPassed: number;
    criticalFailed: number;
    criticalUnknown: number;
    highPassed: number;
    highFailed: number;
    highUnknown: number;
    highPassRate: number;
  };
  metrics: LaunchReadinessMetrics;
  gates: LaunchReadinessGate[];
}

const OPEN_DISPUTE_STATUSES: DisputeStatus[] = [
  "OPEN",
  "UNDER_REVIEW",
  "EVIDENCE_REQUESTED",
  "ESCALATED",
];

const DISPUTE_TOUCH_ACTIONS = [
  "admin.dispute.status.update",
  "admin.dispute.assignment.update",
  "admin.dispute.resolve",
] as const;

const RECONCILIATION_ACTIONS = [
  "admin.reconciliation.run",
  "system.reconciliation.run",
] as const;

const LIFECYCLE_ACTIONS = [
  "admin.lifecycle.run",
  "system.lifecycle.run",
] as const;

function toHours(start: Date, end: Date) {
  return (end.getTime() - start.getTime()) / (60 * 60 * 1000);
}

function percentile(values: number[], p: number) {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const rank = Math.ceil(p * sorted.length) - 1;
  const idx = Math.min(Math.max(rank, 0), sorted.length - 1);
  return sorted[idx];
}

function ratio(numerator: number, denominator: number) {
  if (denominator <= 0) return null;
  return numerator / denominator;
}

function asPercent(value: number | null) {
  if (value === null) return "N/A";
  return `${(value * 100).toFixed(2)}%`;
}

function asHours(value: number | null) {
  if (value === null) return "N/A";
  return `${value.toFixed(2)}h`;
}

function parseManualBool(value: string | undefined) {
  if (value === "1") return true;
  if (value === "0") return false;
  return null;
}

function gate(params: GateInput): LaunchReadinessGate {
  return params;
}

export async function buildLaunchReadinessReport(options?: {
  lookbackDays?: number;
  now?: Date;
}): Promise<LaunchReadinessReport> {
  const now = options?.now ?? new Date();
  const lookbackDays = Math.min(Math.max(options?.lookbackDays ?? 30, 7), 180);
  const windowStart = new Date(now.getTime() - lookbackDays * 24 * 60 * 60 * 1000);
  const twentyFourHoursAgo = new Date(now.getTime() - 24 * 60 * 60 * 1000);
  const fifteenMinutesAgo = new Date(now.getTime() - 15 * 60 * 1000);
  const sixtyDaysAgo = new Date(now.getTime() - 60 * 24 * 60 * 60 * 1000);

  const [
    totalEscrowsCreated,
    fundedEscrowsCreated,
    settledOrRefundedEscrowsCreated,
    disputedEscrowsCreatedRaw,
    escrowsForRepeatUsage,
    disputesInWindow,
    openDisputes,
    unresolvedWebhookFailuresOlderThan24h,
    staleReceivedWebhookEventsOlderThan15m,
    reconciliationRunsLast24h,
    lifecycleRunsLast24h,
  ] = await Promise.all([
    db.escrow.count({ where: { createdAt: { gte: windowStart } } }),
    db.escrow.count({
      where: {
        createdAt: { gte: windowStart },
        fundedAt: { not: null },
      },
    }),
    db.escrow.count({
      where: {
        createdAt: { gte: windowStart },
        status: { in: [EscrowStatus.SETTLED, EscrowStatus.REFUNDED] },
      },
    }),
    db.dispute.findMany({
      where: { createdAt: { gte: windowStart } },
      select: { escrowId: true },
      distinct: ["escrowId"],
    }),
    db.escrow.findMany({
      where: { createdAt: { gte: sixtyDaysAgo } },
      select: { buyerId: true, sellerId: true },
    }),
    db.dispute.findMany({
      where: { createdAt: { gte: windowStart } },
      select: { id: true, createdAt: true, resolvedAt: true },
    }),
    db.dispute.findMany({
      where: { status: { in: OPEN_DISPUTE_STATUSES } },
      select: { createdAt: true },
    }),
    db.providerWebhookEvent.count({
      where: {
        status: "FAILED",
        receivedAt: { lte: twentyFourHoursAgo },
      },
    }),
    db.providerWebhookEvent.count({
      where: {
        status: "RECEIVED",
        receivedAt: { lte: fifteenMinutesAgo },
      },
    }),
    db.adminAuditLog.count({
      where: {
        action: { in: [...RECONCILIATION_ACTIONS] },
        createdAt: { gte: twentyFourHoursAgo },
      },
    }),
    db.adminAuditLog.count({
      where: {
        action: { in: [...LIFECYCLE_ACTIONS] },
        createdAt: { gte: twentyFourHoursAgo },
      },
    }),
  ]);

  const disputedEscrowsCreated = disputedEscrowsCreatedRaw.length;

  const activeUserActivity = new Map<string, number>();
  for (const escrow of escrowsForRepeatUsage) {
    activeUserActivity.set(
      escrow.buyerId,
      (activeUserActivity.get(escrow.buyerId) || 0) + 1
    );
    activeUserActivity.set(
      escrow.sellerId,
      (activeUserActivity.get(escrow.sellerId) || 0) + 1
    );
  }
  const activeUsers = activeUserActivity.size;
  const repeatUsers = [...activeUserActivity.values()].filter((count) => count >= 2).length;
  const repeatUsageRate60d = ratio(repeatUsers, activeUsers);

  const disputeIds = disputesInWindow.map((d) => d.id);
  const disputeTouchLogs =
    disputeIds.length > 0
      ? await db.adminAuditLog.findMany({
          where: {
            targetType: "dispute",
            targetId: { in: disputeIds },
            action: { in: [...DISPUTE_TOUCH_ACTIONS] },
          },
          select: { targetId: true, createdAt: true },
          orderBy: { createdAt: "asc" },
        })
      : [];

  const firstTouchByDispute = new Map<string, Date>();
  for (const log of disputeTouchLogs) {
    if (!log.targetId) continue;
    if (!firstTouchByDispute.has(log.targetId)) {
      firstTouchByDispute.set(log.targetId, log.createdAt);
    }
  }

  const firstResponseHours = disputesInWindow.map((dispute) => {
    const firstTouch = firstTouchByDispute.get(dispute.id);
    return firstTouch ? toHours(dispute.createdAt, firstTouch) : toHours(dispute.createdAt, now);
  });
  const disputeFirstResponseP95Hours = percentile(firstResponseHours, 0.95);

  const resolvedHours = disputesInWindow
    .filter((dispute) => Boolean(dispute.resolvedAt))
    .map((dispute) => toHours(dispute.createdAt, dispute.resolvedAt as Date));
  const disputeResolutionP90Hours = percentile(resolvedHours, 0.9);

  const openDisputeHours = openDisputes.map((dispute) => toHours(dispute.createdAt, now));
  const openDisputeAgeP95Hours = percentile(openDisputeHours, 0.95);

  const activationRate = ratio(fundedEscrowsCreated, totalEscrowsCreated);
  const fundedToResolutionRate = ratio(
    settledOrRefundedEscrowsCreated,
    fundedEscrowsCreated
  );
  const disputeRate = ratio(disputedEscrowsCreated, fundedEscrowsCreated);

  const legalApproved = parseManualBool(process.env.LAUNCH_LEGAL_APPROVED);
  const unitEconomicsPositive = parseManualBool(
    process.env.LAUNCH_UNIT_ECONOMICS_POSITIVE
  );
  const incidentDrillsCompletedRaw = Number.parseInt(
    process.env.LAUNCH_INCIDENT_DRILLS_COMPLETED || "",
    10
  );
  const incidentDrillsCompleted = Number.isFinite(incidentDrillsCompletedRaw)
    ? incidentDrillsCompletedRaw
    : null;

  const gates: LaunchReadinessGate[] = [
    gate({
      id: "critical.legal_model_approved",
      title: "Legal/Regulatory Model Approved",
      severity: "critical",
      target: "LAUNCH_LEGAL_APPROVED=1",
      value:
        legalApproved === null ? "Not configured" : legalApproved ? "Approved" : "Not approved",
      status: legalApproved === null ? "unknown" : legalApproved ? "pass" : "fail",
      details:
        "Manual gate. Set env LAUNCH_LEGAL_APPROVED=1 only after legal sign-off for custody/escrow model.",
    }),
    gate({
      id: "critical.reconciliation_recent",
      title: "Reconciliation Run in Last 24h",
      severity: "critical",
      target: ">= 1 run / 24h",
      value: `${reconciliationRunsLast24h} runs`,
      status: reconciliationRunsLast24h >= 1 ? "pass" : "fail",
    }),
    gate({
      id: "critical.webhook_failures_resolved",
      title: "No Webhook Failures Older Than 24h",
      severity: "critical",
      target: "0 failed events older than 24h",
      value: `${unresolvedWebhookFailuresOlderThan24h} failed events`,
      status: unresolvedWebhookFailuresOlderThan24h === 0 ? "pass" : "fail",
    }),
    gate({
      id: "critical.dispute_first_response_sla",
      title: "Dispute First Response SLA (P95)",
      severity: "critical",
      target: "<= 4h",
      value: asHours(disputeFirstResponseP95Hours),
      status:
        disputeFirstResponseP95Hours === null
          ? "unknown"
          : disputeFirstResponseP95Hours <= 4
            ? "pass"
            : "fail",
    }),
    gate({
      id: "critical.dispute_resolution_sla",
      title: "Dispute Resolution SLA (P90)",
      severity: "critical",
      target: "<= 72h",
      value: asHours(disputeResolutionP90Hours),
      status:
        disputeResolutionP90Hours === null
          ? "unknown"
          : disputeResolutionP90Hours <= 72
            ? "pass"
            : "fail",
    }),
    gate({
      id: "critical.incident_drills",
      title: "Incident Drills Completed",
      severity: "critical",
      target: ">= 2 drills",
      value:
        incidentDrillsCompleted === null ? "Not configured" : `${incidentDrillsCompleted} drills`,
      status:
        incidentDrillsCompleted === null
          ? "unknown"
          : incidentDrillsCompleted >= 2
            ? "pass"
            : "fail",
      details:
        "Manual gate. Set LAUNCH_INCIDENT_DRILLS_COMPLETED to executed drill count.",
    }),
    gate({
      id: "critical.unit_economics",
      title: "Unit Economics Positive",
      severity: "critical",
      target: "LAUNCH_UNIT_ECONOMICS_POSITIVE=1",
      value:
        unitEconomicsPositive === null
          ? "Not configured"
          : unitEconomicsPositive
            ? "Positive"
            : "Negative",
      status:
        unitEconomicsPositive === null
          ? "unknown"
          : unitEconomicsPositive
            ? "pass"
            : "fail",
      details:
        "Manual gate. Set only after finance confirms positive contribution margin.",
    }),
    gate({
      id: "high.activation_rate",
      title: "Escrow Activation Rate",
      severity: "high",
      target: ">= 35%",
      value: asPercent(activationRate),
      status:
        activationRate === null ? "unknown" : activationRate >= 0.35 ? "pass" : "fail",
    }),
    gate({
      id: "high.funded_to_resolution_rate",
      title: "Funded -> Settled/Refunded Rate",
      severity: "high",
      target: ">= 70%",
      value: asPercent(fundedToResolutionRate),
      status:
        fundedToResolutionRate === null
          ? "unknown"
          : fundedToResolutionRate >= 0.7
            ? "pass"
            : "fail",
    }),
    gate({
      id: "high.dispute_rate",
      title: "Dispute Rate",
      severity: "high",
      target: "<= 8%",
      value: asPercent(disputeRate),
      status: disputeRate === null ? "unknown" : disputeRate <= 0.08 ? "pass" : "fail",
    }),
    gate({
      id: "high.repeat_usage_60d",
      title: "Repeat Usage Rate (60d)",
      severity: "high",
      target: ">= 25%",
      value: asPercent(repeatUsageRate60d),
      status:
        repeatUsageRate60d === null
          ? "unknown"
          : repeatUsageRate60d >= 0.25
            ? "pass"
            : "fail",
    }),
    gate({
      id: "high.open_dispute_age",
      title: "Open Dispute Age (P95)",
      severity: "high",
      target: "<= 72h",
      value: asHours(openDisputeAgeP95Hours),
      status:
        openDisputeAgeP95Hours === null
          ? "unknown"
          : openDisputeAgeP95Hours <= 72
            ? "pass"
            : "fail",
    }),
    gate({
      id: "high.lifecycle_recent",
      title: "Lifecycle Automation Run in Last 24h",
      severity: "high",
      target: ">= 1 run / 24h",
      value: `${lifecycleRunsLast24h} runs`,
      status: lifecycleRunsLast24h >= 1 ? "pass" : "fail",
    }),
    gate({
      id: "high.stale_received_webhooks",
      title: "Stale Received Webhook Events",
      severity: "high",
      target: "0 RECEIVED events older than 15m",
      value: `${staleReceivedWebhookEventsOlderThan15m} events`,
      status: staleReceivedWebhookEventsOlderThan15m === 0 ? "pass" : "fail",
    }),
  ];

  const critical = gates.filter((g) => g.severity === "critical");
  const high = gates.filter((g) => g.severity === "high");

  const criticalPassed = critical.filter((g) => g.status === "pass").length;
  const criticalFailed = critical.filter((g) => g.status === "fail").length;
  const criticalUnknown = critical.filter((g) => g.status === "unknown").length;
  const highPassed = high.filter((g) => g.status === "pass").length;
  const highFailed = high.filter((g) => g.status === "fail").length;
  const highUnknown = high.filter((g) => g.status === "unknown").length;
  const highKnown = highPassed + highFailed;
  const highPassRate = highKnown === 0 ? 0 : highPassed / highKnown;

  let decision: LaunchDecision = "CONDITIONAL_GO";
  if (criticalFailed > 0) {
    decision = "NO_GO";
  } else if (criticalUnknown === 0 && highPassRate >= 0.7) {
    decision = "GO";
  } else {
    decision = "CONDITIONAL_GO";
  }

  return {
    decision,
    summary: {
      criticalPassed,
      criticalFailed,
      criticalUnknown,
      highPassed,
      highFailed,
      highUnknown,
      highPassRate,
    },
    metrics: {
      lookbackDays,
      windowStartIso: windowStart.toISOString(),
      asOfIso: now.toISOString(),
      totalEscrowsCreated,
      fundedEscrowsCreated,
      settledOrRefundedEscrowsCreated,
      disputedEscrowsCreated,
      activationRate,
      fundedToResolutionRate,
      disputeRate,
      repeatUsageRate60d,
      disputeFirstResponseP95Hours,
      disputeResolutionP90Hours,
      openDisputeAgeP95Hours,
      unresolvedWebhookFailuresOlderThan24h,
      staleReceivedWebhookEventsOlderThan15m,
      reconciliationRunsLast24h,
      lifecycleRunsLast24h,
    },
    gates,
  };
}
