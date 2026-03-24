/**
 * SureDeal — Escrow State Machine
 * 
 * Defines all valid state transitions and business rules
 * for the escrow lifecycle.
 */

import { DisputeStatus, EscrowStatus } from "@prisma/client";
import { db } from "./db";
import { logger } from "./logger";
import {
    notifyUsers,
    notifyEscrowCreated,
    notifyEscrowFunded,
    notifyEscrowStatusChanged,
} from "./notifications";
import {
    createTransferRecipient,
    initiateRefund,
    initiateTransfer,
} from "./payments";
import { calculateFee, generateReference } from "./utils";

// ============================================================
// STATE MACHINE DEFINITION
// ============================================================

/**
 * Valid state transitions map.
 * Key = current status, Value = array of allowed next statuses.
 */
const VALID_TRANSITIONS: Record<EscrowStatus, EscrowStatus[]> = {
    CREATED: [EscrowStatus.AWAITING_PAYMENT, EscrowStatus.CANCELLED],
    AWAITING_PAYMENT: [EscrowStatus.FUNDED, EscrowStatus.EXPIRED, EscrowStatus.CANCELLED],
    FUNDED: [EscrowStatus.DELIVERED, EscrowStatus.DISPUTED, EscrowStatus.CANCELLED],
    DELIVERED: [EscrowStatus.COMPLETED, EscrowStatus.DISPUTED],
    COMPLETED: [EscrowStatus.SETTLED],
    DISPUTED: [EscrowStatus.RESOLVED_RELEASE, EscrowStatus.RESOLVED_REFUND],
    RESOLVED_RELEASE: [EscrowStatus.SETTLED],
    RESOLVED_REFUND: [EscrowStatus.REFUNDED],
    SETTLED: [],
    REFUNDED: [],
    EXPIRED: [],
    CANCELLED: [],
};

/**
 * Check if a state transition is valid.
 */
export function isValidTransition(from: EscrowStatus, to: EscrowStatus): boolean {
    return VALID_TRANSITIONS[from]?.includes(to) ?? false;
}

/**
 * Terminal states — no further transitions allowed.
 */
export function isTerminalState(status: EscrowStatus): boolean {
    return VALID_TRANSITIONS[status]?.length === 0;
}

// ============================================================
// ESCROW OPERATIONS
// ============================================================

export interface CreateEscrowInput {
    title: string;
    description?: string;
    amount: number; // in naira
    currency?: string;
    category?: string;
    buyerId: string;
    sellerEmail: string;
    deliveryDeadline?: Date;
    inspectionPeriod?: number;
    metadata?: Record<string, unknown>;
}

/**
 * Create a new escrow transaction.
 */
export async function createEscrow(input: CreateEscrowInput) {
    const amountInKobo = BigInt(Math.round(input.amount * 100));
    const fee = calculateFee(amountInKobo);

    // Find or lookup seller by email
    const seller = await db.user.findUnique({
        where: { email: input.sellerEmail },
    });

    if (!seller) {
        throw new Error("Seller not found. They must register on SureDeal first.");
    }

    if (seller.id === input.buyerId) {
        throw new Error("You cannot create an escrow with yourself.");
    }

    const escrow = await db.escrow.create({
        data: {
            title: input.title,
            description: input.description,
            amount: amountInKobo,
            currency: input.currency || "NGN",
            fee,
            status: EscrowStatus.AWAITING_PAYMENT,
            category: (input.category as never) || "PRODUCT",
            buyerId: input.buyerId,
            sellerId: seller.id,
            inspectionPeriod: input.inspectionPeriod || 3,
            deliveryDeadline: input.deliveryDeadline,
            expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000), // 24 hours to pay
            paymentReference: generateReference("ESC"),
            statusHistory: {
                create: {
                    fromStatus: EscrowStatus.CREATED,
                    toStatus: EscrowStatus.AWAITING_PAYMENT,
                    changedById: input.buyerId,
                    reason: "Escrow created",
                },
            },
        },
        include: {
            buyer: { select: { id: true, name: true, email: true } },
            seller: { select: { id: true, name: true, email: true } },
        },
    });

    await notifyEscrowCreated({
        escrowId: escrow.id,
        title: escrow.title,
        buyerId: escrow.buyerId,
        sellerId: escrow.sellerId,
    });

    return escrow;
}

/**
 * Transition an escrow to a new state with validation.
 */
export async function transitionEscrow(
    escrowId: string,
    newStatus: EscrowStatus,
    userId: string,
    reason?: string
) {
    const escrow = await db.escrow.findUnique({
        where: { id: escrowId },
    });

    if (!escrow) {
        throw new Error("Escrow not found.");
    }

    if (!isValidTransition(escrow.status, newStatus)) {
        throw new Error(
            `Invalid transition from ${escrow.status} to ${newStatus}.`
        );
    }

    // Business rule enforcement
    validateTransitionPermissions(escrow, newStatus, userId);

    // Determine timestamp fields to update
    const timestampUpdates: Record<string, Date> = {};
    if (newStatus === EscrowStatus.FUNDED) timestampUpdates.fundedAt = new Date();
    if (newStatus === EscrowStatus.DELIVERED) timestampUpdates.deliveredAt = new Date();
    if (newStatus === EscrowStatus.COMPLETED) timestampUpdates.completedAt = new Date();
    if (newStatus === EscrowStatus.SETTLED) timestampUpdates.settledAt = new Date();

    const updated = await db.$transaction(async (tx) => {
        // Update escrow
        const updatedEscrow = await tx.escrow.update({
            where: { id: escrowId },
            data: {
                status: newStatus,
                ...timestampUpdates,
            },
        });

        // Record status change in history
        await tx.escrowStatusHistory.create({
            data: {
                escrowId,
                fromStatus: escrow.status,
                toStatus: newStatus,
                changedById: userId,
                reason,
            },
        });

        return updatedEscrow;
    });

    await notifyEscrowStatusChanged({
        escrowId: escrow.id,
        title: escrow.title,
        status: newStatus,
        buyerId: escrow.buyerId,
        sellerId: escrow.sellerId,
    });

    return updated;
}

/**
 * Mark an escrow as funded (called from payment webhook).
 */
export async function markEscrowFunded(
    paymentReference: string,
    externalRef: string
) {
    const escrow = await db.escrow.findUnique({
        where: { paymentReference },
    });

    if (!escrow) {
        throw new Error("Escrow not found for payment reference.");
    }

    if (escrow.status !== EscrowStatus.AWAITING_PAYMENT) {
        // Idempotent — already funded
        if (escrow.status === EscrowStatus.FUNDED) return escrow;
        throw new Error(`Cannot fund escrow in ${escrow.status} state.`);
    }

    const result = await db.$transaction(async (tx) => {
        // Update escrow status
        const updated = await tx.escrow.update({
            where: { id: escrow.id },
            data: {
                status: EscrowStatus.FUNDED,
                fundedAt: new Date(),
            },
        });

        // Create funding transaction record
        await tx.transaction.create({
            data: {
                escrowId: escrow.id,
                userId: escrow.buyerId,
                type: "FUNDING",
                status: "COMPLETED",
                amount: escrow.amount,
                currency: escrow.currency,
                reference: generateReference("TXN"),
                externalRef,
                description: `Payment for escrow: ${escrow.title}`,
            },
        });

        // Record status change
        await tx.escrowStatusHistory.create({
            data: {
                escrowId: escrow.id,
                fromStatus: EscrowStatus.AWAITING_PAYMENT,
                toStatus: EscrowStatus.FUNDED,
                changedById: escrow.buyerId,
                reason: "Payment confirmed via Paystack",
            },
        });

        return updated;
    });

    await notifyEscrowFunded({
        escrowId: escrow.id,
        title: escrow.title,
        buyerId: escrow.buyerId,
        sellerId: escrow.sellerId,
        amount: escrow.amount.toString(),
        currency: escrow.currency,
    });

    return result;
}

/**
 * Release escrow funds to seller (buyer confirms delivery).
 */
export async function confirmDelivery(escrowId: string, buyerId: string) {
    return transitionEscrow(escrowId, EscrowStatus.COMPLETED, buyerId, "Buyer confirmed delivery");
}

/**
 * Mark escrow as delivered by seller.
 */
export async function markDelivered(escrowId: string, sellerId: string) {
    return transitionEscrow(escrowId, EscrowStatus.DELIVERED, sellerId, "Seller marked as delivered");
}

/**
 * Initiate payout to seller for a completed/released escrow.
 * Idempotent for existing pending/completed payout transactions.
 */
export async function initiateEscrowPayout(escrowId: string) {
    const escrow = await db.escrow.findUnique({
        where: { id: escrowId },
        include: {
            seller: {
                select: {
                    id: true,
                    name: true,
                    bankName: true,
                    bankCode: true,
                    bankAccountNo: true,
                },
            },
        },
    });

    if (!escrow) {
        throw new Error("Escrow not found.");
    }

    if (
        escrow.status !== EscrowStatus.COMPLETED &&
        escrow.status !== EscrowStatus.RESOLVED_RELEASE &&
        escrow.status !== EscrowStatus.SETTLED
    ) {
        throw new Error(`Escrow ${escrow.id} is not ready for payout.`);
    }

    if (escrow.status === EscrowStatus.SETTLED) {
        return { initiated: false, settled: true };
    }

    const existingPayout = await db.transaction.findFirst({
        where: {
            escrowId: escrow.id,
            type: "PAYOUT",
            status: { in: ["PENDING", "COMPLETED"] },
        },
        orderBy: { createdAt: "desc" },
    });

    if (existingPayout) {
        return {
            initiated: false,
            settled: existingPayout.status === "COMPLETED",
            payoutTransaction: existingPayout,
        };
    }

    if (!escrow.seller.bankCode || !escrow.seller.bankAccountNo) {
        throw new Error("Seller payout details are incomplete.");
    }

    const payoutAmount = escrow.amount - escrow.fee;
    if (payoutAmount <= 0) {
        throw new Error("Invalid payout amount after fee deduction.");
    }

    const recipientCode = await createTransferRecipient({
        name: escrow.seller.name || "SureDeal Seller",
        accountNumber: escrow.seller.bankAccountNo,
        bankCode: escrow.seller.bankCode,
    });

    const payoutReference = generateReference("PAYOUT");
    const transfer = await initiateTransfer({
        recipientCode,
        amount: Number(payoutAmount),
        reference: payoutReference,
        reason: `Escrow payout for ${escrow.title}`,
    });

    const payoutStatus = transfer.status === "success" ? "COMPLETED" : "PENDING";

    const payoutTransaction = await db.transaction.create({
        data: {
            escrowId: escrow.id,
            userId: escrow.sellerId,
            type: "PAYOUT",
            status: payoutStatus,
            amount: payoutAmount,
            currency: escrow.currency,
            reference: generateReference("TXN"),
            externalRef: transfer.reference,
            description: `Payout for escrow: ${escrow.title}`,
            metadata: {
                transferCode: transfer.transferCode,
                recipientCode,
                payoutReference,
            },
        },
    });

    if (payoutStatus === "COMPLETED") {
        await transitionEscrow(
            escrow.id,
            EscrowStatus.SETTLED,
            escrow.buyerId,
            "Payout completed"
        );
    }

    return {
        initiated: true,
        settled: payoutStatus === "COMPLETED",
        payoutTransaction,
    };
}

/**
 * Mark an escrow settled after Paystack sends transfer.success webhook.
 */
export async function settleEscrowFromTransferWebhook(transferReference: string) {
    const payoutTxn = await db.transaction.findFirst({
        where: {
            type: "PAYOUT",
            externalRef: transferReference,
        },
        include: {
            escrow: true,
        },
    });

    if (!payoutTxn) {
        return null;
    }

    if (payoutTxn.status !== "COMPLETED") {
        await db.transaction.update({
            where: { id: payoutTxn.id },
            data: { status: "COMPLETED" },
        });
    }

    const escrow = payoutTxn.escrow;
    if (
        escrow &&
        escrow.status !== EscrowStatus.SETTLED &&
        (escrow.status === EscrowStatus.COMPLETED ||
            escrow.status === EscrowStatus.RESOLVED_RELEASE)
    ) {
        await transitionEscrow(
            escrow.id,
            EscrowStatus.SETTLED,
            escrow.buyerId,
            "Payout confirmed by transfer.success webhook"
        );
    }

    return payoutTxn;
}

/**
 * Mark payout transaction as failed when transfer.failed webhook is received.
 */
export async function markPayoutFailed(
    transferReference: string,
    reason?: string
) {
    const payoutTxn = await db.transaction.findFirst({
        where: {
            type: "PAYOUT",
            externalRef: transferReference,
        },
    });

    if (!payoutTxn) {
        return null;
    }

    const previousMetadata =
        payoutTxn.metadata && typeof payoutTxn.metadata === "object"
            ? (payoutTxn.metadata as Record<string, unknown>)
            : {};

    return db.transaction.update({
        where: { id: payoutTxn.id },
        data: {
            status: "FAILED",
            metadata: {
                ...previousMetadata,
                payoutFailureReason: reason || "Transfer failed",
                payoutFailedAt: new Date().toISOString(),
            },
        },
    });
}

function isSuccessfulProviderStatus(status?: string) {
    if (!status) return false;
    return ["success", "completed", "processed", "approved"].includes(
        status.toLowerCase()
    );
}

function isFailedProviderStatus(status?: string) {
    if (!status) return false;
    return ["failed", "rejected", "reversed", "cancelled"].includes(
        status.toLowerCase()
    );
}

/**
 * Initiate refund to buyer for escrow resolved in buyer's favor.
 * Creates/updates REFUND transaction and transitions escrow to REFUNDED when completed.
 */
export async function initiateEscrowRefund(params: {
    escrowId: string;
    initiatedById: string;
    reason?: string;
}) {
    const escrow = await db.escrow.findUnique({
        where: { id: params.escrowId },
        select: {
            id: true,
            title: true,
            amount: true,
            currency: true,
            status: true,
            buyerId: true,
            paymentReference: true,
        },
    });

    if (!escrow) {
        throw new Error("Escrow not found.");
    }

    if (
        escrow.status !== EscrowStatus.RESOLVED_REFUND &&
        escrow.status !== EscrowStatus.REFUNDED
    ) {
        throw new Error(`Escrow ${escrow.id} is not ready for refund.`);
    }

    if (escrow.status === EscrowStatus.REFUNDED) {
        return { initiated: false, refunded: true };
    }

    const existingRefund = await db.transaction.findFirst({
        where: {
            escrowId: escrow.id,
            type: "REFUND",
            status: { in: ["PENDING", "COMPLETED"] },
        },
        orderBy: { createdAt: "desc" },
    });

    if (existingRefund) {
        if (existingRefund.status === "COMPLETED") {
            await transitionEscrow(
                escrow.id,
                EscrowStatus.REFUNDED,
                params.initiatedById,
                "Refund already completed"
            );
        }

        return {
            initiated: false,
            refunded: existingRefund.status === "COMPLETED",
            refundTransaction: existingRefund,
        };
    }

    const fundingTxn = await db.transaction.findFirst({
        where: {
            escrowId: escrow.id,
            type: "FUNDING",
            status: "COMPLETED",
        },
        orderBy: { createdAt: "desc" },
    });

    if (!fundingTxn) {
        throw new Error("No completed funding transaction found for refund.");
    }

    const providerTransactionReference =
        fundingTxn.externalRef || escrow.paymentReference || fundingTxn.reference;

    let providerStatus = "pending";
    let providerRefundReference = generateReference("REFUND");
    let refundStatus: "PENDING" | "COMPLETED" | "FAILED" = "PENDING";
    let failureReason: string | undefined;

    try {
        const refund = await initiateRefund({
            transaction: providerTransactionReference,
            amount: Number(escrow.amount),
            merchantNote:
                params.reason || `Refund for escrow ${escrow.id}`,
            customerNote: "Escrow dispute resolved in your favor",
        });

        providerStatus = refund.status;
        providerRefundReference = refund.reference;

        if (isSuccessfulProviderStatus(refund.status)) {
            refundStatus = "COMPLETED";
        } else if (isFailedProviderStatus(refund.status)) {
            refundStatus = "FAILED";
            failureReason = `Provider returned ${refund.status}`;
        }
    } catch (error) {
        refundStatus = "FAILED";
        providerStatus = "error";
        failureReason =
            error instanceof Error ? error.message : "Refund initiation failed";
        logger.error("Refund initiation failed", {
            escrowId: escrow.id,
            error: failureReason,
        });
    }

    const refundTransaction = await db.transaction.create({
        data: {
            escrowId: escrow.id,
            userId: escrow.buyerId,
            type: "REFUND",
            status: refundStatus,
            amount: escrow.amount,
            currency: escrow.currency,
            reference: generateReference("TXN"),
            externalRef: providerRefundReference,
            description: `Refund for escrow: ${escrow.title}`,
            metadata: {
                source: "admin_dispute_resolution",
                providerStatus,
                providerTransactionReference,
                initiatedById: params.initiatedById,
                failureReason,
            },
        },
    });

    if (refundStatus === "COMPLETED") {
        await transitionEscrow(
            escrow.id,
            EscrowStatus.REFUNDED,
            params.initiatedById,
            "Refund completed after admin dispute decision"
        );
    }

    return {
        initiated: true,
        refunded: refundStatus === "COMPLETED",
        refundTransaction,
    };
}

/**
 * Mark refund transaction as completed and move escrow to REFUNDED.
 */
export async function markRefundCompleted(
    refundReference: string,
    reason = "Refund confirmed by provider"
) {
    const refundTxn = await db.transaction.findFirst({
        where: {
            type: "REFUND",
            OR: [{ externalRef: refundReference }, { reference: refundReference }],
        },
        include: { escrow: true },
    });

    if (!refundTxn) {
        return null;
    }

    const previousMetadata =
        refundTxn.metadata && typeof refundTxn.metadata === "object"
            ? (refundTxn.metadata as Record<string, unknown>)
            : {};

    if (refundTxn.status !== "COMPLETED") {
        await db.transaction.update({
            where: { id: refundTxn.id },
            data: {
                status: "COMPLETED",
                metadata: {
                    ...previousMetadata,
                    providerStatus: "completed",
                    refundedAt: new Date().toISOString(),
                },
            },
        });
    }

    const escrow = refundTxn.escrow;
    if (escrow && escrow.status === EscrowStatus.RESOLVED_REFUND) {
        await transitionEscrow(
            escrow.id,
            EscrowStatus.REFUNDED,
            escrow.buyerId,
            reason
        );
    }

    return refundTxn;
}

/**
 * Mark refund transaction as failed.
 */
export async function markRefundFailed(
    refundReference: string,
    reason?: string
) {
    const refundTxn = await db.transaction.findFirst({
        where: {
            type: "REFUND",
            OR: [{ externalRef: refundReference }, { reference: refundReference }],
        },
    });

    if (!refundTxn) {
        return null;
    }

    const previousMetadata =
        refundTxn.metadata && typeof refundTxn.metadata === "object"
            ? (refundTxn.metadata as Record<string, unknown>)
            : {};

    return db.transaction.update({
        where: { id: refundTxn.id },
        data: {
            status: "FAILED",
            metadata: {
                ...previousMetadata,
                providerStatus: "failed",
                refundFailureReason: reason || "Refund failed",
                refundFailedAt: new Date().toISOString(),
            },
        },
    });
}

/**
 * Update dispute workflow status by admin without issuing final resolution.
 */
export async function updateDisputeStatusByAdmin(params: {
    disputeId: string;
    status: "UNDER_REVIEW" | "EVIDENCE_REQUESTED" | "ESCALATED";
    adminId: string;
    notes?: string;
}) {
    const dispute = await db.dispute.findUnique({
        where: { id: params.disputeId },
        include: {
            escrow: {
                select: {
                    id: true,
                    title: true,
                    buyerId: true,
                    sellerId: true,
                },
            },
        },
    });

    if (!dispute) {
        throw new Error("Dispute not found.");
    }

    const terminalStatuses: DisputeStatus[] = [
        "RESOLVED_BUYER",
        "RESOLVED_SELLER",
        "CLOSED",
    ];
    if (terminalStatuses.includes(dispute.status)) {
        throw new Error(`Dispute cannot be updated from status ${dispute.status}.`);
    }

    if (dispute.status === params.status) {
        return dispute;
    }

    const updatedDispute = await db.dispute.update({
        where: { id: dispute.id },
        data: {
            status: params.status,
            adminNotes: params.notes,
        },
    });

    const statusMessage =
        params.status === "UNDER_REVIEW"
            ? "Dispute is now under active admin review."
            : params.status === "EVIDENCE_REQUESTED"
              ? "Additional evidence has been requested by admin."
              : "Dispute has been escalated for priority handling.";

    await notifyUsers([
        {
            userId: dispute.escrow.buyerId,
            type: "SYSTEM",
            title: "Dispute status updated",
            message: `${statusMessage} Escrow: "${dispute.escrow.title}".`,
            link: `/dashboard/escrows/${dispute.escrow.id}`,
            metadata: {
                disputeId: dispute.id,
                status: params.status,
                previousStatus: dispute.status,
            },
        },
        {
            userId: dispute.escrow.sellerId,
            type: "SYSTEM",
            title: "Dispute status updated",
            message: `${statusMessage} Escrow: "${dispute.escrow.title}".`,
            link: `/dashboard/escrows/${dispute.escrow.id}`,
            metadata: {
                disputeId: dispute.id,
                status: params.status,
                previousStatus: dispute.status,
            },
        },
    ]);

    return updatedDispute;
}

/**
 * Resolve a dispute as an admin and apply escrow/financial side effects.
 */
export async function resolveDisputeByAdmin(params: {
    disputeId: string;
    decision: "RESOLVED_BUYER" | "RESOLVED_SELLER";
    adminId: string;
    notes?: string;
}) {
    const dispute = await db.dispute.findUnique({
        where: { id: params.disputeId },
        include: {
            escrow: true,
        },
    });

    if (!dispute) {
        throw new Error("Dispute not found.");
    }

    const resolvableStatuses: DisputeStatus[] = [
        "OPEN",
        "UNDER_REVIEW",
        "EVIDENCE_REQUESTED",
        "ESCALATED",
    ];

    if (!resolvableStatuses.includes(dispute.status)) {
        throw new Error(`Dispute is not resolvable from status ${dispute.status}.`);
    }

    if (dispute.escrow.status !== EscrowStatus.DISPUTED) {
        throw new Error("Escrow is not currently in disputed state.");
    }

    const transitionTarget =
        params.decision === "RESOLVED_SELLER"
            ? EscrowStatus.RESOLVED_RELEASE
            : EscrowStatus.RESOLVED_REFUND;

    const result = await db.$transaction(async (tx) => {
        const updatedDispute = await tx.dispute.update({
            where: { id: dispute.id },
            data: {
                status: params.decision,
                adminDecision:
                    params.decision === "RESOLVED_SELLER"
                        ? "RELEASE_TO_SELLER"
                        : "REFUND_TO_BUYER",
                adminNotes: params.notes,
                resolvedAt: new Date(),
            },
        });

        await tx.escrow.update({
            where: { id: dispute.escrowId },
            data: {
                status: transitionTarget,
            },
        });

        await tx.escrowStatusHistory.create({
            data: {
                escrowId: dispute.escrowId,
                fromStatus: dispute.escrow.status,
                toStatus: transitionTarget,
                changedById: params.adminId,
                reason:
                    params.decision === "RESOLVED_SELLER"
                        ? "Admin resolved dispute in favor of seller"
                        : "Admin resolved dispute in favor of buyer",
            },
        });

        return updatedDispute;
    });

    await notifyEscrowStatusChanged({
        escrowId: dispute.escrowId,
        title: dispute.escrow.title,
        status: transitionTarget,
        buyerId: dispute.escrow.buyerId,
        sellerId: dispute.escrow.sellerId,
    });

    let payoutInitiated = false;
    let refundInitiated = false;
    let refundCompleted = false;

    if (params.decision === "RESOLVED_SELLER") {
        try {
            const payoutResult = await initiateEscrowPayout(dispute.escrowId);
            payoutInitiated = payoutResult.initiated;
        } catch (error) {
            // Dispute remains resolved; payout can be retried through settlement endpoint.
            logger.error("Admin resolution payout warning", {
                disputeId: dispute.id,
                escrowId: dispute.escrowId,
                error: error instanceof Error ? error.message : "unknown",
            });
        }
    }

    if (params.decision === "RESOLVED_BUYER") {
        try {
            const refundResult = await initiateEscrowRefund({
                escrowId: dispute.escrowId,
                initiatedById: params.adminId,
                reason: params.notes,
            });
            refundInitiated = refundResult.initiated;
            refundCompleted = refundResult.refunded;
        } catch (error) {
            logger.error("Admin resolution refund warning", {
                disputeId: dispute.id,
                escrowId: dispute.escrowId,
                error: error instanceof Error ? error.message : "unknown",
            });
        }
    }

    return {
        dispute: result,
        payoutInitiated,
        refundInitiated,
        refundCompleted,
    };
}

// ============================================================
// HELPERS
// ============================================================

interface EscrowLike {
    buyerId: string;
    sellerId: string;
    status: EscrowStatus;
}

function validateTransitionPermissions(
    escrow: EscrowLike,
    newStatus: EscrowStatus,
    userId: string
) {
    // Only seller can mark as delivered
    if (newStatus === EscrowStatus.DELIVERED && userId !== escrow.sellerId) {
        throw new Error("Only the seller can mark an escrow as delivered.");
    }

    // Only buyer can confirm delivery
    if (newStatus === EscrowStatus.COMPLETED && userId !== escrow.buyerId) {
        throw new Error("Only the buyer can confirm delivery.");
    }

    // Only buyer/seller can cancel (while still in early states)
    if (
        newStatus === EscrowStatus.CANCELLED &&
        userId !== escrow.buyerId &&
        userId !== escrow.sellerId
    ) {
        throw new Error("Only the buyer or seller can cancel this escrow.");
    }
}

/**
 * Get escrows for a user with pagination.
 */
export async function getUserEscrows(
    userId: string,
    options: {
        status?: EscrowStatus;
        role?: "buyer" | "seller" | "both";
        page?: number;
        limit?: number;
    } = {}
) {
    const { status, role = "both", page = 1, limit = 10 } = options;
    const skip = (page - 1) * limit;

    const where: Record<string, unknown> = {};

    if (role === "buyer") where.buyerId = userId;
    else if (role === "seller") where.sellerId = userId;
    else where.OR = [{ buyerId: userId }, { sellerId: userId }];

    if (status) where.status = status;

    const [escrows, total] = await Promise.all([
        db.escrow.findMany({
            where,
            include: {
                buyer: { select: { id: true, name: true, email: true, image: true } },
                seller: { select: { id: true, name: true, email: true, image: true } },
            },
            orderBy: { createdAt: "desc" },
            skip,
            take: limit,
        }),
        db.escrow.count({ where }),
    ]);

    return {
        escrows,
        total,
        page,
        totalPages: Math.ceil(total / limit),
    };
}
