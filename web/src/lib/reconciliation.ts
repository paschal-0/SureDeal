import { EscrowStatus, Prisma } from "@prisma/client";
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
import {
    getProviderAvailableBalanceKobo,
    verifyPayment,
    verifyRefund,
    verifyTransfer,
} from "./payments";
import { getPayoutFreezeThresholdKobo } from "./payout-policy";
import { processPayoutOrchestrationQueue } from "./payout-orchestration";
import { syncReconciliationReviewItems } from "./reconciliation-review";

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
        bankAvailableBalanceKobo: string | null;
        platformExpectedBalanceKobo: string;
        varianceKobo: string | null;
        bankVarianceKobo: string | null;
        payoutFreezeActivated: boolean;
    };
    errors: string[];
}

export interface DailyReconciliationResult {
    ran: boolean;
    dayId: string;
    summary: ReconciliationSummary | null;
    reason?: "already_ran";
    providerBalanceSource?: "paystack" | "override" | "env" | "unavailable";
}

function asBigInt(value: bigint | number | string) {
    if (typeof value === "bigint") return value;
    if (typeof value === "number") return BigInt(Math.round(value));
    return BigInt(value);
}

function utcDayId(value: Date) {
    return value.toISOString().slice(0, 10);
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
    bankAvailableBalanceKobo?: bigint | number | string;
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
            bankAvailableBalanceKobo:
                typeof options?.bankAvailableBalanceKobo !== "undefined"
                    ? String(options.bankAvailableBalanceKobo)
                    : null,
            platformExpectedBalanceKobo: "0",
            varianceKobo: null,
            bankVarianceKobo: null,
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
                await markEscrowFunded(escrow.paymentReference, verified.reference, {
                    paidAmountKobo: BigInt(verified.amount),
                });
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

    const threshold = asBigInt(
        typeof options?.freezeThresholdKobo !== "undefined"
            ? options.freezeThresholdKobo
            : getPayoutFreezeThresholdKobo()
    );
    const providerVariance =
        typeof options?.providerAvailableBalanceKobo !== "undefined"
            ? asBigInt(options.providerAvailableBalanceKobo) - expectedBalance
            : null;
    const bankVariance =
        typeof options?.bankAvailableBalanceKobo !== "undefined"
            ? asBigInt(options.bankAvailableBalanceKobo) - expectedBalance
            : null;
    if (providerVariance !== null) {
        summary.controls.varianceKobo = providerVariance.toString();
    }
    if (bankVariance !== null) {
        summary.controls.bankVarianceKobo = bankVariance.toString();
    }

    const providerOutOfBand =
        providerVariance !== null &&
        (providerVariance < -threshold || providerVariance > threshold);
    const bankOutOfBand =
        bankVariance !== null &&
        (bankVariance < -threshold || bankVariance > threshold);

    if (providerOutOfBand || bankOutOfBand) {
        summary.controls.payoutFreezeActivated = true;
        await db.adminAuditLog.create({
            data: {
                action: "system.payout.freeze",
                targetType: "control",
                targetId: "payouts",
                metadata: {
                    reason: "reconciliation_mismatch",
                    varianceKobo: providerVariance !== null ? providerVariance.toString() : null,
                    bankVarianceKobo: bankVariance !== null ? bankVariance.toString() : null,
                    providerBalanceKobo:
                        typeof options?.providerAvailableBalanceKobo !== "undefined"
                            ? String(options.providerAvailableBalanceKobo)
                            : null,
                    bankBalanceKobo:
                        typeof options?.bankAvailableBalanceKobo !== "undefined"
                            ? String(options.bankAvailableBalanceKobo)
                            : null,
                    expectedBalanceKobo: expectedBalance.toString(),
                },
            },
        });
        await sendOpsAlert({
            event: "reconciliation.payout.freeze",
            severity: "critical",
            message: "Payout execution frozen due to reconciliation mismatch.",
            context: {
                varianceKobo: providerVariance !== null ? providerVariance.toString() : null,
                bankVarianceKobo: bankVariance !== null ? bankVariance.toString() : null,
                expectedBalanceKobo: expectedBalance.toString(),
            },
        });
    } else if (
        typeof options?.providerAvailableBalanceKobo !== "undefined" ||
        typeof options?.bankAvailableBalanceKobo !== "undefined"
    ) {
        await db.adminAuditLog.create({
            data: {
                action: "system.payout.unfreeze",
                targetType: "control",
                targetId: "payouts",
                metadata: {
                    reason: "reconciliation_in_tolerance",
                    varianceKobo: providerVariance !== null ? providerVariance.toString() : null,
                    bankVarianceKobo: bankVariance !== null ? bankVariance.toString() : null,
                },
            },
        });
    }

    await syncReconciliationReviewItems(summary);

    return summary;
}

export async function runDailyFinancialReconciliation(options?: {
    now?: Date;
    force?: boolean;
    limit?: number;
    providerAvailableBalanceKobo?: bigint | number | string;
    bankAvailableBalanceKobo?: bigint | number | string;
    freezeThresholdKobo?: bigint | number | string;
}) {
    const now = options?.now ?? new Date();
    const dayId = utcDayId(now);
    if (!options?.force) {
        const existing = await db.adminAuditLog.findFirst({
            where: {
                action: "system.reconciliation.daily.run",
                targetType: "reconciliation",
                targetId: dayId,
            },
            select: { id: true },
        });
        if (existing) {
            return {
                ran: false,
                dayId,
                summary: null,
                reason: "already_ran",
            } satisfies DailyReconciliationResult;
        }
    }

    let providerBalance: string | undefined;
    let bankBalance: string | undefined;
    let providerBalanceSource: DailyReconciliationResult["providerBalanceSource"] = "unavailable";

    if (typeof options?.providerAvailableBalanceKobo !== "undefined") {
        providerBalance = String(options.providerAvailableBalanceKobo);
        providerBalanceSource = "override";
    } else if (process.env.RECON_PROVIDER_AVAILABLE_BALANCE_KOBO) {
        providerBalance = process.env.RECON_PROVIDER_AVAILABLE_BALANCE_KOBO;
        providerBalanceSource = "env";
    } else {
        try {
            const liveBalance = await getProviderAvailableBalanceKobo("NGN");
            providerBalance = liveBalance.toString();
            providerBalanceSource = "paystack";
        } catch (error) {
            const message = error instanceof Error ? error.message : "unknown";
            await sendOpsAlert({
                event: "reconciliation.provider_balance.unavailable",
                severity: "warning",
                message: "Could not fetch Paystack provider balance for daily reconciliation.",
                context: {
                    dayId,
                    error: message,
                },
            });
        }
    }
    if (typeof options?.bankAvailableBalanceKobo !== "undefined") {
        bankBalance = String(options.bankAvailableBalanceKobo);
    } else if (process.env.RECON_BANK_AVAILABLE_BALANCE_KOBO) {
        bankBalance = process.env.RECON_BANK_AVAILABLE_BALANCE_KOBO;
    }

    const summary = await runFinancialReconciliation({
        limit: options?.limit ?? 200,
        providerAvailableBalanceKobo: providerBalance,
        bankAvailableBalanceKobo: bankBalance,
        freezeThresholdKobo: options?.freezeThresholdKobo,
    });
    const dailyRunMetadata = {
        dayId,
        providerBalanceSource,
        providerAvailableBalanceKobo: providerBalance ?? null,
        bankAvailableBalanceKobo: bankBalance ?? null,
        freezeThresholdKobo:
            typeof options?.freezeThresholdKobo !== "undefined"
                ? String(options.freezeThresholdKobo)
                : null,
        summary: JSON.parse(JSON.stringify(summary)) as Record<string, unknown>,
    };

    await db.adminAuditLog.create({
        data: {
            action: "system.reconciliation.daily.run",
            targetType: "reconciliation",
            targetId: dayId,
            metadata: dailyRunMetadata as unknown as Prisma.InputJsonValue,
        },
    });

    return {
        ran: true,
        dayId,
        summary,
        providerBalanceSource,
    } satisfies DailyReconciliationResult;
}
