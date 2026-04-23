import { DisputeStatus, EscrowStatus, type Prisma } from "@prisma/client";
import { db } from "./db";
import { initiateEscrowPayout, transitionEscrow } from "./escrow-engine";
import { logger } from "./logger";
import { notifyUsers } from "./notifications";
import { processPayoutOrchestrationQueue } from "./payout-orchestration";
import { processPendingVisionAnalyses } from "./vision";

const DAY_MS = 24 * 60 * 60 * 1000;
const DEFAULT_DISPUTE_ESCALATION_DAYS = 3;
const DISPUTE_ESCALATION_SOURCE_STATUSES: DisputeStatus[] = [
  "OPEN",
  "UNDER_REVIEW",
  "EVIDENCE_REQUESTED",
];

export interface LifecycleAutomationSummary {
  expired: {
    checked: number;
    transitioned: number;
  };
  autoReleased: {
    checked: number;
    transitionedToCompleted: number;
    payoutInitiated: number;
  };
  disputes: {
    checked: number;
    escalated: number;
    evidenceDeadlineBreaches: number;
    remindersSent: number;
  };
  payoutQueue: {
    checked: number;
    completed: number;
    retried: number;
    deadLettered: number;
  };
  vision: {
    checked: number;
    completed: number;
    failed: number;
    touchedDisputes: number;
  };
  errors: string[];
}

function isAutoReleaseDue(deliveredAt: Date, inspectionPeriod: number, now: Date) {
  const dueAt = new Date(deliveredAt.getTime() + inspectionPeriod * DAY_MS);
  return dueAt <= now;
}

/**
 * Applies time-based lifecycle transitions for escrows:
 * - AWAITING_PAYMENT -> EXPIRED when expiresAt has elapsed.
 * - DELIVERED -> COMPLETED when inspection window has elapsed and autoRelease=true.
 */
export async function runEscrowLifecycleAutomation(options?: {
  limit?: number;
  now?: Date;
  disputeEscalationDays?: number;
}) {
  const limit = options?.limit ?? 50;
  const now = options?.now ?? new Date();
  const disputeEscalationDays = Number.isFinite(options?.disputeEscalationDays)
    ? Math.max(1, options!.disputeEscalationDays as number)
    : (() => {
        const parsed = Number.parseInt(
          process.env.DISPUTE_ESCALATION_DAYS || `${DEFAULT_DISPUTE_ESCALATION_DAYS}`,
          10
        );
        if (!Number.isFinite(parsed) || parsed <= 0) {
          return DEFAULT_DISPUTE_ESCALATION_DAYS;
        }
        return parsed;
      })();

  const summary: LifecycleAutomationSummary = {
    expired: { checked: 0, transitioned: 0 },
    autoReleased: {
      checked: 0,
      transitionedToCompleted: 0,
      payoutInitiated: 0,
    },
    disputes: {
      checked: 0,
      escalated: 0,
      evidenceDeadlineBreaches: 0,
      remindersSent: 0,
    },
    payoutQueue: {
      checked: 0,
      completed: 0,
      retried: 0,
      deadLettered: 0,
    },
    vision: {
      checked: 0,
      completed: 0,
      failed: 0,
      touchedDisputes: 0,
    },
    errors: [],
  };

  const expiringEscrows = await db.escrow.findMany({
    where: {
      status: EscrowStatus.AWAITING_PAYMENT,
      expiresAt: { lte: now },
    },
    select: {
      id: true,
      buyerId: true,
    },
    orderBy: { expiresAt: "asc" },
    take: limit,
  });

  summary.expired.checked = expiringEscrows.length;

  for (const escrow of expiringEscrows) {
    try {
      await transitionEscrow(
        escrow.id,
        EscrowStatus.EXPIRED,
        escrow.buyerId,
        "Auto-expired: payment window elapsed"
      );
      summary.expired.transitioned += 1;
    } catch (error) {
      const message = error instanceof Error ? error.message : "unknown";
      summary.errors.push(`expire:${escrow.id}:${message}`);
      logger.error("Auto-expire failed", {
        escrowId: escrow.id,
        error: message,
      });
    }
  }

  const deliveredEscrows = await db.escrow.findMany({
    where: {
      status: EscrowStatus.DELIVERED,
      autoRelease: true,
      deliveredAt: { not: null },
    },
    select: {
      id: true,
      buyerId: true,
      deliveredAt: true,
      inspectionPeriod: true,
    },
    orderBy: { deliveredAt: "asc" },
    take: Math.max(limit * 5, limit),
  });

  const dueForAutoRelease = deliveredEscrows
    .filter((escrow) => {
      if (!escrow.deliveredAt) return false;
      return isAutoReleaseDue(escrow.deliveredAt, escrow.inspectionPeriod, now);
    })
    .slice(0, limit);

  summary.autoReleased.checked = dueForAutoRelease.length;

  for (const escrow of dueForAutoRelease) {
    try {
      await transitionEscrow(
        escrow.id,
        EscrowStatus.COMPLETED,
        escrow.buyerId,
        "Auto-release: inspection period elapsed"
      );
      summary.autoReleased.transitionedToCompleted += 1;

      try {
        const payout = await initiateEscrowPayout(escrow.id, {
          initiatedById: escrow.buyerId,
          source: "system.lifecycle.auto_release",
        });
        if (payout.initiated) {
          summary.autoReleased.payoutInitiated += 1;
        }
      } catch (payoutError) {
        const payoutMessage =
          payoutError instanceof Error ? payoutError.message : "unknown";
        summary.errors.push(`payout:${escrow.id}:${payoutMessage}`);
        logger.error("Auto-release payout initiation failed", {
          escrowId: escrow.id,
          error: payoutMessage,
        });
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : "unknown";
      summary.errors.push(`auto_release:${escrow.id}:${message}`);
      logger.error("Auto-release completion failed", {
        escrowId: escrow.id,
        error: message,
      });
    }
  }

  const escalationCutoff = new Date(now.getTime() - disputeEscalationDays * DAY_MS);
  const escalationCandidates = await db.dispute.findMany({
    where: {
      status: { in: DISPUTE_ESCALATION_SOURCE_STATUSES },
      OR: [
        { resolutionDueAt: { lte: now } },
        { updatedAt: { lte: escalationCutoff } },
      ],
    },
    select: {
      id: true,
      escrowId: true,
      status: true,
      queueTier: true,
      resolutionDueAt: true,
      metadata: true,
      escrow: {
        select: {
          id: true,
          title: true,
          buyerId: true,
          sellerId: true,
        },
      },
    },
    orderBy: { updatedAt: "asc" },
    take: limit,
  });

  const reminderWindowStart = now;
  const reminderWindowEnd = new Date(now.getTime() + 6 * 60 * 60 * 1000);
  const reminderCandidates = await db.dispute.findMany({
    where: {
      status: { in: ["OPEN", "UNDER_REVIEW", "EVIDENCE_REQUESTED", "ESCALATED"] },
      OR: [
        {
          evidenceDueAt: {
            gte: reminderWindowStart,
            lte: reminderWindowEnd,
          },
        },
        {
          resolutionDueAt: {
            gte: reminderWindowStart,
            lte: reminderWindowEnd,
          },
        },
      ],
    },
    select: {
      id: true,
      status: true,
      metadata: true,
      evidenceDueAt: true,
      resolutionDueAt: true,
      escrow: {
        select: {
          id: true,
          title: true,
          buyerId: true,
          sellerId: true,
        },
      },
    },
    take: Math.max(limit * 3, limit),
  });

  for (const dispute of reminderCandidates) {
    try {
      const currentMetadata =
        dispute.metadata &&
        typeof dispute.metadata === "object" &&
        !Array.isArray(dispute.metadata)
          ? (dispute.metadata as Prisma.JsonObject)
          : {};
      const reminders =
        currentMetadata.reminders &&
        typeof currentMetadata.reminders === "object" &&
        !Array.isArray(currentMetadata.reminders)
          ? (currentMetadata.reminders as Prisma.JsonObject)
          : {};

      const shouldSendEvidenceReminder =
        dispute.evidenceDueAt &&
        dispute.evidenceDueAt.getTime() > now.getTime() &&
        dispute.evidenceDueAt.getTime() <= reminderWindowEnd.getTime() &&
        reminders.evidenceReminderSent !== true;

      const shouldSendResolutionReminder =
        dispute.resolutionDueAt &&
        dispute.resolutionDueAt.getTime() > now.getTime() &&
        dispute.resolutionDueAt.getTime() <= reminderWindowEnd.getTime() &&
        reminders.resolutionReminderSent !== true;

      if (!shouldSendEvidenceReminder && !shouldSendResolutionReminder) {
        continue;
      }

      await notifyUsers([
        {
          userId: dispute.escrow.buyerId,
          type: "SYSTEM",
          title: "Dispute SLA reminder",
          message: shouldSendEvidenceReminder
            ? `Evidence deadline is approaching for escrow "${dispute.escrow.title}".`
            : `Resolution deadline is approaching for escrow "${dispute.escrow.title}".`,
          link: `/dashboard/escrows/${dispute.escrow.id}`,
          metadata: { disputeId: dispute.id },
        },
        {
          userId: dispute.escrow.sellerId,
          type: "SYSTEM",
          title: "Dispute SLA reminder",
          message: shouldSendEvidenceReminder
            ? `Evidence deadline is approaching for escrow "${dispute.escrow.title}".`
            : `Resolution deadline is approaching for escrow "${dispute.escrow.title}".`,
          link: `/dashboard/escrows/${dispute.escrow.id}`,
          metadata: { disputeId: dispute.id },
        },
      ]);

      await db.dispute.update({
        where: { id: dispute.id },
        data: {
          metadata: {
            ...currentMetadata,
            reminders: {
              ...reminders,
              evidenceReminderSent: shouldSendEvidenceReminder
                ? true
                : reminders.evidenceReminderSent,
              resolutionReminderSent: shouldSendResolutionReminder
                ? true
                : reminders.resolutionReminderSent,
              lastReminderAt: now.toISOString(),
            },
          } as Prisma.InputJsonValue,
        },
      });
      summary.disputes.remindersSent += 1;
    } catch (error) {
      const message = error instanceof Error ? error.message : "unknown";
      summary.errors.push(`dispute_reminder:${dispute.id}:${message}`);
      logger.error("Dispute reminder dispatch failed", {
        disputeId: dispute.id,
        error: message,
      });
    }
  }

  for (const dispute of escalationCandidates) {
    try {
      const currentMetadata =
        dispute.metadata &&
        typeof dispute.metadata === "object" &&
        !Array.isArray(dispute.metadata)
          ? (dispute.metadata as Prisma.JsonObject)
          : {};

      await db.$transaction(async (tx) => {
        await tx.dispute.update({
          where: { id: dispute.id },
          data: {
            status: "ESCALATED",
            queueTier: "SENIOR_REVIEW",
            adminNotes: `Auto-escalated after ${disputeEscalationDays} days without resolution.`,
            resolutionDueAt: new Date(now.getTime() + 24 * 60 * 60 * 1000),
            metadata: {
              ...currentMetadata,
              escalatedAt: now.toISOString(),
              escalationReason: "stale_dispute_sla_breach",
              queueTier: "SENIOR_REVIEW",
            } as Prisma.InputJsonValue,
          },
        });
        await tx.disputeEvent.create({
          data: {
            disputeId: dispute.id,
            eventType: "SLA_BREACH",
            title: "SLA breach auto-escalation",
            detail: "Dispute auto-escalated after SLA breach.",
            metadata: {
              previousStatus: dispute.status,
              previousQueueTier: dispute.queueTier,
            },
          },
        });
      });
      summary.disputes.escalated += 1;

      await notifyUsers([
        {
          userId: dispute.escrow.buyerId,
          type: "SYSTEM",
          title: "Dispute escalated",
          message: `Dispute on escrow "${dispute.escrow.title}" has been escalated for priority admin review.`,
          link: `/dashboard/escrows/${dispute.escrow.id}`,
          metadata: {
            disputeId: dispute.id,
            escrowId: dispute.escrow.id,
            previousStatus: dispute.status,
          },
        },
        {
          userId: dispute.escrow.sellerId,
          type: "SYSTEM",
          title: "Dispute escalated",
          message: `Dispute on escrow "${dispute.escrow.title}" has been escalated for priority admin review.`,
          link: `/dashboard/escrows/${dispute.escrow.id}`,
          metadata: {
            disputeId: dispute.id,
            escrowId: dispute.escrow.id,
            previousStatus: dispute.status,
          },
        },
      ]);
    } catch (error) {
      const message = error instanceof Error ? error.message : "unknown";
      summary.errors.push(`dispute_escalation:${dispute.id}:${message}`);
      logger.error("Dispute escalation failed", {
        disputeId: dispute.id,
        error: message,
      });
    }
  }

  const activeDisputes = await db.dispute.findMany({
    where: {
      status: { in: ["OPEN", "UNDER_REVIEW", "EVIDENCE_REQUESTED", "ESCALATED"] },
    },
    select: { id: true, metadata: true, evidenceDueAt: true },
    take: Math.max(limit * 4, limit),
  });
  summary.disputes.checked = activeDisputes.length;
  summary.disputes.evidenceDeadlineBreaches = activeDisputes.filter((dispute) => {
    if (dispute.evidenceDueAt) {
      return dispute.evidenceDueAt.getTime() <= now.getTime();
    }
    if (!dispute.metadata || typeof dispute.metadata !== "object" || Array.isArray(dispute.metadata)) {
      return false;
    }
    const rawDueAt = (dispute.metadata as Record<string, unknown>).evidenceDueAt;
    if (typeof rawDueAt !== "string" || rawDueAt.length === 0) return false;
    return new Date(rawDueAt).getTime() <= now.getTime();
  }).length;

  const payoutQueue = await processPayoutOrchestrationQueue({ limit, now });
  summary.payoutQueue = {
    checked: payoutQueue.checked,
    completed: payoutQueue.completed,
    retried: payoutQueue.retried,
    deadLettered: payoutQueue.deadLettered,
  };
  summary.errors.push(...payoutQueue.errors);

  const visionQueue = await processPendingVisionAnalyses({
    limit: Math.max(limit, 30),
  });
  summary.vision = {
    checked: visionQueue.checked,
    completed: visionQueue.completed,
    failed: visionQueue.failed,
    touchedDisputes: visionQueue.touchedDisputes,
  };

  return summary;
}
