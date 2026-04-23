import { EscrowStatus } from "@prisma/client";
import { db } from "./db";

export interface OperationsMetricsSnapshot {
  asOfIso: string;
  fundedEscrows: number;
  settledEscrows: number;
  refundedEscrows: number;
  pendingPayouts: number;
  deadLetteredPayouts: number;
  failedWebhookEvents24h: number;
  receivedWebhookBacklog15m: number;
  openDisputes: number;
  disputeQuality30d: {
    resolvedCount: number;
    avgResolutionHours: number | null;
    p90ResolutionHours: number | null;
    repeatDisputerRate: number | null;
    decisionOverrideRate: number | null;
    avgEvidenceScore: number | null;
    highRiskShare: number | null;
  };
}

function percentile(values: number[], p: number) {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const rank = Math.ceil(p * sorted.length) - 1;
  const idx = Math.min(Math.max(rank, 0), sorted.length - 1);
  return sorted[idx];
}

export async function buildOperationsMetricsSnapshot(now = new Date()) {
  const twentyFourHoursAgo = new Date(now.getTime() - 24 * 60 * 60 * 1000);
  const fifteenMinutesAgo = new Date(now.getTime() - 15 * 60 * 1000);
  const thirtyDaysAgo = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);

  const [
    fundedEscrows,
    settledEscrows,
    refundedEscrows,
    pendingPayouts,
    deadLetteredPayouts,
    failedWebhookEvents24h,
    receivedWebhookBacklog15m,
    openDisputes,
    disputesLast30d,
    resolvedDisputes30d,
    highRiskDisputes30d,
  ] = await Promise.all([
    db.escrow.count({ where: { status: EscrowStatus.FUNDED } }),
    db.escrow.count({ where: { status: EscrowStatus.SETTLED } }),
    db.escrow.count({ where: { status: EscrowStatus.REFUNDED } }),
    db.transaction.count({
      where: {
        type: "PAYOUT",
        status: "PENDING",
      },
    }),
    db.transaction.count({
      where: {
        type: "PAYOUT",
        metadata: {
          path: ["orchestrationStatus"],
          equals: "DEAD_LETTER",
        },
      },
    }),
    db.providerWebhookEvent.count({
      where: {
        status: "FAILED",
        receivedAt: { gte: twentyFourHoursAgo },
      },
    }),
    db.providerWebhookEvent.count({
      where: {
        status: "RECEIVED",
        receivedAt: { lte: fifteenMinutesAgo },
      },
    }),
    db.dispute.count({
      where: {
        status: { in: ["OPEN", "UNDER_REVIEW", "EVIDENCE_REQUESTED", "ESCALATED"] },
      },
    }),
    db.dispute.findMany({
      where: { createdAt: { gte: thirtyDaysAgo } },
      select: { openedById: true, metadata: true, riskLevel: true },
    }),
    db.dispute.findMany({
      where: {
        resolvedAt: { gte: thirtyDaysAgo },
        status: { in: ["RESOLVED_BUYER", "RESOLVED_SELLER", "CLOSED"] },
      },
      select: {
        createdAt: true,
        resolvedAt: true,
        evidenceScore: true,
        metadata: true,
      },
    }),
    db.dispute.count({
      where: {
        createdAt: { gte: thirtyDaysAgo },
        riskLevel: { in: ["HIGH", "CRITICAL"] },
      },
    }),
  ]);

  const resolutionHours = resolvedDisputes30d.map((dispute) => {
    const end = dispute.resolvedAt || dispute.createdAt;
    return Math.max(0, (end.getTime() - dispute.createdAt.getTime()) / (60 * 60 * 1000));
  });
  const avgResolutionHours =
    resolutionHours.length > 0
      ? Number((resolutionHours.reduce((sum, value) => sum + value, 0) / resolutionHours.length).toFixed(2))
      : null;
  const p90ResolutionHours = percentile(resolutionHours, 0.9);

  const distinctDisputers = new Map<string, number>();
  for (const dispute of disputesLast30d) {
    distinctDisputers.set(
      dispute.openedById,
      (distinctDisputers.get(dispute.openedById) || 0) + 1
    );
  }
  const repeatDisputers = [...distinctDisputers.values()].filter((count) => count >= 2).length;
  const repeatDisputerRate =
    distinctDisputers.size > 0
      ? Number((repeatDisputers / distinctDisputers.size).toFixed(4))
      : null;

  const overrides = resolvedDisputes30d.filter((dispute) => {
    if (!dispute.metadata || typeof dispute.metadata !== "object" || Array.isArray(dispute.metadata)) {
      return false;
    }
    const decisionMatrix = (dispute.metadata as Record<string, unknown>).decisionMatrix;
    if (!decisionMatrix || typeof decisionMatrix !== "object" || Array.isArray(decisionMatrix)) {
      return false;
    }
    return (decisionMatrix as Record<string, unknown>).override === true;
  }).length;
  const decisionOverrideRate =
    resolvedDisputes30d.length > 0
      ? Number((overrides / resolvedDisputes30d.length).toFixed(4))
      : null;

  const avgEvidenceScore =
    resolvedDisputes30d.length > 0
      ? Number(
          (
            resolvedDisputes30d.reduce((sum, dispute) => sum + (dispute.evidenceScore || 0), 0) /
            resolvedDisputes30d.length
          ).toFixed(2)
        )
      : null;
  const highRiskShare =
    disputesLast30d.length > 0
      ? Number((highRiskDisputes30d / disputesLast30d.length).toFixed(4))
      : null;

  return {
    asOfIso: now.toISOString(),
    fundedEscrows,
    settledEscrows,
    refundedEscrows,
    pendingPayouts,
    deadLetteredPayouts,
    failedWebhookEvents24h,
    receivedWebhookBacklog15m,
    openDisputes,
    disputeQuality30d: {
      resolvedCount: resolvedDisputes30d.length,
      avgResolutionHours,
      p90ResolutionHours,
      repeatDisputerRate,
      decisionOverrideRate,
      avgEvidenceScore,
      highRiskShare,
    },
  } as OperationsMetricsSnapshot;
}
