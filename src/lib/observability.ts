import { EscrowStatus } from "@prisma/client";
import { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { sendOpsAlert } from "@/lib/ops-alert";
import { recordOpsIncidentAlert } from "@/lib/ops-incidents";

export interface OperationalObservabilitySnapshot {
  asOfIso: string;
  failedWebhooks1h: number;
  stuckEscrowsAwaitingPayment: number;
  stuckEscrowsFunded: number;
  delayedPayouts: number;
  sseStreamErrors15m: number;
  slaBreaches24h: number;
  triggeredAlerts: string[];
}

function threshold(name: string, fallback: number) {
  const parsed = Number.parseInt(process.env[name] || "", 10);
  if (!Number.isFinite(parsed) || parsed < 1) return fallback;
  return parsed;
}

async function alertCooldownActive(eventKey: string, now: Date) {
  const thirtyMinutesAgo = new Date(now.getTime() - 30 * 60 * 1000);
  const previous = await db.adminAuditLog.findFirst({
    where: {
      action: "system.ops.alert.dispatched",
      targetType: "ops_alert",
      targetId: eventKey,
      createdAt: { gte: thirtyMinutesAgo },
    },
    select: { id: true },
  });
  return Boolean(previous);
}

async function dispatchAlert(params: {
  eventKey: string;
  severity: "warning" | "critical";
  message: string;
  context: Record<string, unknown>;
  now: Date;
}) {
  await recordOpsIncidentAlert({
    alertKey: params.eventKey,
    severity: params.severity,
    title: params.eventKey,
    message: params.message,
    source: "observability",
    context: params.context,
    now: params.now,
  });

  if (await alertCooldownActive(params.eventKey, params.now)) {
    return false;
  }
  await sendOpsAlert({
    event: params.eventKey,
    severity: params.severity,
    message: params.message,
    context: params.context,
  });
  await db.adminAuditLog.create({
    data: {
      action: "system.ops.alert.dispatched",
      targetType: "ops_alert",
      targetId: params.eventKey,
      metadata: {
        severity: params.severity,
        message: params.message,
        context: params.context,
      } as Prisma.InputJsonValue,
    },
  });
  return true;
}

export async function buildOperationalObservabilitySnapshot(now = new Date()) {
  const oneHourAgo = new Date(now.getTime() - 60 * 60 * 1000);
  const fifteenMinutesAgo = new Date(now.getTime() - 15 * 60 * 1000);
  const oneDayAgo = new Date(now.getTime() - 24 * 60 * 60 * 1000);
  const awaitingPaymentStuckCutoff = new Date(now.getTime() - 2 * 60 * 60 * 1000);
  const fundedStuckCutoff = new Date(now.getTime() - 3 * 24 * 60 * 60 * 1000);
  const delayedPayoutCutoff = new Date(now.getTime() - 2 * 60 * 60 * 1000);

  const [
    failedWebhooks1h,
    stuckEscrowsAwaitingPayment,
    stuckEscrowsFunded,
    delayedPayouts,
    sseStreamErrors15m,
    slaBreaches24h,
  ] = await Promise.all([
    db.providerWebhookEvent.count({
      where: {
        status: "FAILED",
        receivedAt: { gte: oneHourAgo },
      },
    }),
    db.escrow.count({
      where: {
        status: EscrowStatus.AWAITING_PAYMENT,
        expiresAt: { lte: awaitingPaymentStuckCutoff },
      },
    }),
    db.escrow.count({
      where: {
        status: EscrowStatus.FUNDED,
        fundedAt: { lte: fundedStuckCutoff },
      },
    }),
    db.transaction.count({
      where: {
        type: "PAYOUT",
        status: "PENDING",
        createdAt: { lte: delayedPayoutCutoff },
      },
    }),
    db.adminAuditLog.count({
      where: {
        action: { in: ["system.dispute.stream.error", "system.dispute.stream.unstable"] },
        createdAt: { gte: fifteenMinutesAgo },
      },
    }),
    db.disputeEvent.count({
      where: {
        eventType: "SLA_BREACH",
        createdAt: { gte: oneDayAgo },
      },
    }),
  ]);

  return {
    asOfIso: now.toISOString(),
    failedWebhooks1h,
    stuckEscrowsAwaitingPayment,
    stuckEscrowsFunded,
    delayedPayouts,
    sseStreamErrors15m,
    slaBreaches24h,
    triggeredAlerts: [],
  } satisfies OperationalObservabilitySnapshot;
}

export async function runOperationalObservabilitySweep(options?: {
  now?: Date;
  actorId?: string | null;
  source?: "lifecycle" | "reconciliation" | "manual";
}) {
  const now = options?.now ?? new Date();
  const snapshot = await buildOperationalObservabilitySnapshot(now);
  const triggeredAlerts: string[] = [];

  const webhookThreshold = threshold("OPS_ALERT_FAILED_WEBHOOK_THRESHOLD", 5);
  const stuckEscrowThreshold = threshold("OPS_ALERT_STUCK_ESCROW_THRESHOLD", 3);
  const delayedPayoutThreshold = threshold("OPS_ALERT_DELAYED_PAYOUT_THRESHOLD", 3);
  const sseErrorThreshold = threshold("OPS_ALERT_SSE_ERROR_THRESHOLD", 8);
  const slaBreachThreshold = threshold("OPS_ALERT_SLA_BREACH_THRESHOLD", 5);

  if (snapshot.failedWebhooks1h >= webhookThreshold) {
    const dispatched = await dispatchAlert({
      eventKey: "ops.webhook.failures.spike",
      severity: "critical",
      message: "Webhook failures crossed threshold in the past hour.",
      context: { failedWebhooks1h: snapshot.failedWebhooks1h, threshold: webhookThreshold },
      now,
    });
    if (dispatched) triggeredAlerts.push("ops.webhook.failures.spike");
  }

  const totalStuckEscrows =
    snapshot.stuckEscrowsAwaitingPayment + snapshot.stuckEscrowsFunded;
  if (totalStuckEscrows >= stuckEscrowThreshold) {
    const dispatched = await dispatchAlert({
      eventKey: "ops.escrow.stuck.spike",
      severity: "warning",
      message: "Stuck escrow count crossed threshold.",
      context: {
        stuckEscrowsAwaitingPayment: snapshot.stuckEscrowsAwaitingPayment,
        stuckEscrowsFunded: snapshot.stuckEscrowsFunded,
        totalStuckEscrows,
        threshold: stuckEscrowThreshold,
      },
      now,
    });
    if (dispatched) triggeredAlerts.push("ops.escrow.stuck.spike");
  }

  if (snapshot.delayedPayouts >= delayedPayoutThreshold) {
    const dispatched = await dispatchAlert({
      eventKey: "ops.payout.delayed.spike",
      severity: "critical",
      message: "Delayed payout backlog crossed threshold.",
      context: { delayedPayouts: snapshot.delayedPayouts, threshold: delayedPayoutThreshold },
      now,
    });
    if (dispatched) triggeredAlerts.push("ops.payout.delayed.spike");
  }

  if (snapshot.sseStreamErrors15m >= sseErrorThreshold) {
    const dispatched = await dispatchAlert({
      eventKey: "ops.sse.instability.spike",
      severity: "warning",
      message: "SSE stream instability crossed threshold in the past 15 minutes.",
      context: {
        sseStreamErrors15m: snapshot.sseStreamErrors15m,
        threshold: sseErrorThreshold,
      },
      now,
    });
    if (dispatched) triggeredAlerts.push("ops.sse.instability.spike");
  }

  if (snapshot.slaBreaches24h >= slaBreachThreshold) {
    const dispatched = await dispatchAlert({
      eventKey: "ops.dispute.sla.breach.spike",
      severity: "warning",
      message: "Dispute SLA breaches crossed threshold in the past 24 hours.",
      context: { slaBreaches24h: snapshot.slaBreaches24h, threshold: slaBreachThreshold },
      now,
    });
    if (dispatched) triggeredAlerts.push("ops.dispute.sla.breach.spike");
  }

  const enriched = {
    ...snapshot,
    triggeredAlerts,
  } satisfies OperationalObservabilitySnapshot;

  await db.adminAuditLog.create({
    data: {
      actorId: options?.actorId || null,
      action: "system.observability.sweep",
      targetType: "operations",
      targetId: options?.source || "manual",
      metadata: enriched as Prisma.InputJsonValue,
    },
  });

  return enriched;
}
