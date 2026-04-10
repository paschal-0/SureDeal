import { EscrowStatus } from "@prisma/client";
import { db } from "./db";
import { computeEscrowLedgerBalanceKobo } from "./ledger";
import {
    markEscrowFunded,
    markPayoutFailed,
    markRefundCompleted,
    markRefundFailed,
    settleEscrowFromTransferWebhook,
} from "./escrow-engine";
import { logger } from "./logger";
import { sendOpsAlert } from "./ops-alert";
import { verifyPayment, verifyRefund, verifyTransfer } from "./payments";
import { getPayoutFreezeThresholdKobo } from "./payout-policy";
import { processPayoutOrchestrationQueue } from "./payout-orchestration";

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
    queue: {
        checked: number;
        completed: number;
        retried: number;
        deadLettered: number;
    };
    ledger: {
        escrowsChecked: number;
        escrowLiabilityTotalKobo: string;
    };
    controls: {
        providerAvailableBalanceKobo: string | null;
        platformExpectedBalanceKobo: string;
        varianceKobo: string | null;
        payoutFreezeActivated: boolean;
    };
    errors: string[];
}

function asBigInt(value: bigint | number | string) {
    if (typeof value === "bigint") return value;
    if (typeof value === "number") return BigInt(Math.round(value));
    return BigInt(value);
}

async function computePlatformExpectedBalanceKobo() {
    const completedTxns = await db.transaction.findMany({
        where: {
            status: "COMPLETED",
            type: { in: ["FUNDING", "PAYOUT", "REFUND"] },
        },
        select: {
            type: true,
            amount: true,
        },
    });

    let expected = BigInt(0);
    for (const txn of completedTxns) {
        if (txn.type === "FUNDING") expected += txn.amount;
        if (txn.type === "PAYOUT" || txn.type === "REFUND") expected -= txn.amount;
    }
    return expected;
}

/**
 * Reconcile financial records to heal missed webhook deliveries.
 */
export async function runFinancialReconciliation(options?: {
    limit?: number;
    providerAvailableBalanceKobo?: bigint | number | string;
    freezeThresholdKobo?: bigint | number | string;
}) {
    const limit = options?.limit ?? 50;
    const summary: ReconciliationSummary = {
        funding: { checked: 0, confirmed: 0 },
        payouts: { checked: 0, settled: 0, failed: 0 },
        refunds: { checked: 0, completed: 0, failed: 0 },
        queue: { checked: 0, completed: 0, retried: 0, deadLettered: 0 },
        ledger: {
            escrowsChecked: 0,
            escrowLiabilityTotalKobo: "0",
        },
        controls: {
            providerAvailableBalanceKobo:
                typeof options?.providerAvailableBalanceKobo !== "undefined"
                    ? String(options.providerAvailableBalanceKobo)
                    : null,
            platformExpectedBalanceKobo: "0",
            varianceKobo: null,
            payoutFreezeActivated: false,
        },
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

    const queueSummary = await processPayoutOrchestrationQueue({ limit });
    summary.queue = {
        checked: queueSummary.checked,
        completed: queueSummary.completed,
        retried: queueSummary.retried,
        deadLettered: queueSummary.deadLettered,
    };
    summary.errors.push(...queueSummary.errors);

    const escrowIds = await db.escrow.findMany({
        where: {
            status: {
                in: [EscrowStatus.FUNDED, EscrowStatus.DELIVERED, EscrowStatus.COMPLETED, EscrowStatus.DISPUTED, EscrowStatus.RESOLVED_RELEASE, EscrowStatus.RESOLVED_REFUND],
            },
        },
        select: { id: true },
        take: Math.max(limit, 50),
    });

    let totalLiability = BigInt(0);
    for (const escrow of escrowIds) {
        const balance = await computeEscrowLedgerBalanceKobo(escrow.id);
        totalLiability += balance;
    }
    summary.ledger.escrowsChecked = escrowIds.length;
    summary.ledger.escrowLiabilityTotalKobo = totalLiability.toString();

    const expectedBalance = await computePlatformExpectedBalanceKobo();
    summary.controls.platformExpectedBalanceKobo = expectedBalance.toString();

    if (typeof options?.providerAvailableBalanceKobo !== "undefined") {
        const providerBalance = asBigInt(options.providerAvailableBalanceKobo);
        const variance = providerBalance - expectedBalance;
        summary.controls.varianceKobo = variance.toString();
        const threshold = asBigInt(
            typeof options.freezeThresholdKobo !== "undefined"
                ? options.freezeThresholdKobo
                : getPayoutFreezeThresholdKobo()
        );

        if (variance < -threshold || variance > threshold) {
            summary.controls.payoutFreezeActivated = true;
            await db.adminAuditLog.create({
                data: {
                    action: "system.payout.freeze",
                    targetType: "control",
                    targetId: "payouts",
                    metadata: {
                        reason: "reconciliation_mismatch",
                        varianceKobo: variance.toString(),
                        providerBalanceKobo: providerBalance.toString(),
                        expectedBalanceKobo: expectedBalance.toString(),
                    },
                },
            });
            await sendOpsAlert({
                event: "reconciliation.payout.freeze",
                severity: "critical",
                message: "Payout execution frozen due to reconciliation mismatch.",
                context: {
                    varianceKobo: variance.toString(),
                    providerBalanceKobo: providerBalance.toString(),
                    expectedBalanceKobo: expectedBalance.toString(),
                },
            });
        } else {
            await db.adminAuditLog.create({
                data: {
                    action: "system.payout.unfreeze",
                    targetType: "control",
                    targetId: "payouts",
                    metadata: {
                        reason: "reconciliation_in_tolerance",
                        varianceKobo: variance.toString(),
                    },
                },
            });
        }
    }

    return summary;
}
