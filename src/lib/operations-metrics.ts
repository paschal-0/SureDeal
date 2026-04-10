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
}

export async function buildOperationsMetricsSnapshot(now = new Date()) {
  const twentyFourHoursAgo = new Date(now.getTime() - 24 * 60 * 60 * 1000);
  const fifteenMinutesAgo = new Date(now.getTime() - 15 * 60 * 1000);

  const [
    fundedEscrows,
    settledEscrows,
    refundedEscrows,
    pendingPayouts,
    deadLetteredPayouts,
    failedWebhookEvents24h,
    receivedWebhookBacklog15m,
    openDisputes,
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
  ]);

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
  } as OperationsMetricsSnapshot;
}
