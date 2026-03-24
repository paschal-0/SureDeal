import { DisputeStatus, EscrowStatus } from "@prisma/client";
import { db } from "./db";
import { initiateEscrowPayout, transitionEscrow } from "./escrow-engine";
import { logger } from "./logger";
import { notifyUsers } from "./notifications";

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
        const payout = await initiateEscrowPayout(escrow.id);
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

  const escalationCutoff = new Date(
    now.getTime() - disputeEscalationDays * DAY_MS
  );
  const staleDisputes = await db.dispute.findMany({
    where: {
      status: { in: DISPUTE_ESCALATION_SOURCE_STATUSES },
      updatedAt: { lte: escalationCutoff },
    },
    select: {
      id: true,
      escrowId: true,
      status: true,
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

  summary.disputes.checked = staleDisputes.length;

  for (const dispute of staleDisputes) {
    try {
      await db.dispute.update({
        where: { id: dispute.id },
        data: {
          status: "ESCALATED",
          adminNotes: `Auto-escalated after ${disputeEscalationDays} days without resolution.`,
        },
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

  return summary;
}
