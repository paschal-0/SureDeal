import { EscrowStatus } from "@prisma/client";
import { db } from "./db";
import {
    markEscrowFunded,
    markPayoutFailed,
    markRefundCompleted,
    markRefundFailed,
    settleEscrowFromTransferWebhook,
} from "./escrow-engine";
import { logger } from "./logger";
import { verifyPayment, verifyRefund, verifyTransfer } from "./payments";

function isSuccessStatus(status?: string) {
    if (!status) return false;
    return ["success", "completed", "processed", "approved"].includes(
        status.toLowerCase()
    );
}

function isFailedStatus(status?: string) {
    if (!status) return false;
    return ["failed", "rejected", "reversed", "cancelled"].includes(
        status.toLowerCase()
    );
}

export interface ReconciliationSummary {
    funding: {
        checked: number;
        confirmed: number;
    };
    payouts: {
        checked: number;
        settled: number;
        failed: number;
    };
    refunds: {
        checked: number;
        completed: number;
        failed: number;
    };
    errors: string[];
}

/**
 * Reconcile financial records to heal missed webhook deliveries.
 */
export async function runFinancialReconciliation(options?: { limit?: number }) {
    const limit = options?.limit ?? 50;
    const summary: ReconciliationSummary = {
        funding: { checked: 0, confirmed: 0 },
        payouts: { checked: 0, settled: 0, failed: 0 },
        refunds: { checked: 0, completed: 0, failed: 0 },
        errors: [],
    };

    const pendingFundingEscrows = await db.escrow.findMany({
        where: {
            status: EscrowStatus.AWAITING_PAYMENT,
            paymentReference: { not: null },
        },
        select: {
            id: true,
            paymentReference: true,
        },
        take: limit,
        orderBy: { createdAt: "asc" },
    });

    for (const escrow of pendingFundingEscrows) {
        if (!escrow.paymentReference) continue;
        summary.funding.checked += 1;
        try {
            const verified = await verifyPayment(escrow.paymentReference);
            if (verified.verified) {
                await markEscrowFunded(escrow.paymentReference, verified.reference);
                summary.funding.confirmed += 1;
            }
        } catch (error) {
            const message =
                error instanceof Error ? error.message : "Unknown funding verification error";
            summary.errors.push(`funding:${escrow.id}:${message}`);
            logger.error("Funding reconciliation failed", {
                escrowId: escrow.id,
                paymentReference: escrow.paymentReference,
                error: message,
            });
        }
    }

    const pendingPayouts = await db.transaction.findMany({
        where: {
            type: "PAYOUT",
            status: "PENDING",
            externalRef: { not: null },
        },
        select: {
            id: true,
            externalRef: true,
        },
        take: limit,
        orderBy: { createdAt: "asc" },
    });

    for (const payout of pendingPayouts) {
        if (!payout.externalRef) continue;
        summary.payouts.checked += 1;
        try {
            const verified = await verifyTransfer(payout.externalRef);
            if (isSuccessStatus(verified.status)) {
                await settleEscrowFromTransferWebhook(payout.externalRef);
                summary.payouts.settled += 1;
            } else if (isFailedStatus(verified.status)) {
                await markPayoutFailed(payout.externalRef, verified.status);
                summary.payouts.failed += 1;
            }
        } catch (error) {
            const message =
                error instanceof Error ? error.message : "Unknown payout verification error";
            summary.errors.push(`payout:${payout.id}:${message}`);
            logger.error("Payout reconciliation failed", {
                payoutId: payout.id,
                externalRef: payout.externalRef,
                error: message,
            });
        }
    }

    const pendingRefunds = await db.transaction.findMany({
        where: {
            type: "REFUND",
            status: "PENDING",
            externalRef: { not: null },
        },
        select: {
            id: true,
            externalRef: true,
        },
        take: limit,
        orderBy: { createdAt: "asc" },
    });

    for (const refund of pendingRefunds) {
        if (!refund.externalRef) continue;
        summary.refunds.checked += 1;
        try {
            const verified = await verifyRefund(refund.externalRef);
            if (isSuccessStatus(verified.status)) {
                await markRefundCompleted(refund.externalRef, "Refund confirmed by reconciliation");
                summary.refunds.completed += 1;
            } else if (isFailedStatus(verified.status)) {
                await markRefundFailed(refund.externalRef, verified.status);
                summary.refunds.failed += 1;
            }
        } catch (error) {
            const message =
                error instanceof Error ? error.message : "Unknown refund verification error";
            summary.errors.push(`refund:${refund.id}:${message}`);
            logger.error("Refund reconciliation failed", {
                refundId: refund.id,
                externalRef: refund.externalRef,
                error: message,
            });
        }
    }

    return summary;
}
