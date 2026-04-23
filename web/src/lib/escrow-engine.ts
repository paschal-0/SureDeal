/**
 * SureDeal — Escrow State Machine
 * 
 * Defines all valid state transitions and business rules
 * for the escrow lifecycle.
 */

import {
    DisputeReason,
    DisputeEscalationLevel,
    DisputeEventType,
    EscrowFeePayer,
    DisputeMessageAuthorRole,
    DisputePriority,
    DisputeReviewState,
    DisputeStatus,
    EscrowCategory,
    EscrowInitiatorRole,
    EscrowInviteStatus,
    EscrowStatus,
    Prisma,
} from "@prisma/client";
import { db } from "./db";
import { decryptNullable } from "./encryption";
import {
    buildDisputeSlaSchedule,
    computeDisputeRiskScore,
    getDisputeEvidenceChecklist,
    getDisputePlaybook,
    isDecisionAlignedToPlaybook,
    scoreEvidenceCompleteness,
} from "./dispute-policy";
import { postEscrowLedgerJournal } from "./ledger";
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
import { getRequiredPayoutApprovals, isPayoutExecutionFrozen } from "./payout-policy";
import { hasAdminPermission } from "./rbac";
import { RiskBlockedError, runRiskAssessment } from "./risk-engine";
import {
    computeEscrowFundingAmountKobo,
    computeEscrowPayoutAmountKobo,
    computeEscrowRefundBreakdown,
    DEFAULT_NEW_ESCROW_FEE_PAYER,
    resolveEscrowFeePayer,
} from "./escrow-pricing";
import { calculateFee, generateReference } from "./utils";

const ESCROW_INVITE_EXPIRY_HOURS = 72;
const SENIOR_REVIEW_ESCROW_AMOUNT_KOBO = BigInt(100_000_000); // NGN 1,000,000
const SECONDARY_REVIEW_ESCROW_AMOUNT_KOBO = BigInt(200_000_000); // NGN 2,000,000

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

function computeDisputePriority(params: {
    reason: DisputeReason;
    riskLevel: "LOW" | "MEDIUM" | "HIGH" | "CRITICAL";
    riskScore: number;
    escrowAmountKobo: bigint;
}): DisputePriority {
    if (
        params.reason === "FRAUD" ||
        params.riskLevel === "CRITICAL" ||
        params.riskScore >= 85 ||
        params.escrowAmountKobo >= SECONDARY_REVIEW_ESCROW_AMOUNT_KOBO
    ) {
        return "CRITICAL";
    }
    if (
        params.riskLevel === "HIGH" ||
        params.riskScore >= 70 ||
        params.escrowAmountKobo >= SENIOR_REVIEW_ESCROW_AMOUNT_KOBO
    ) {
        return "HIGH";
    }
    if (params.riskLevel === "MEDIUM" || params.riskScore >= 45) {
        return "MEDIUM";
    }
    return "LOW";
}

function shouldRequireSecondaryReview(params: {
    reason: DisputeReason;
    riskLevel: "LOW" | "MEDIUM" | "HIGH" | "CRITICAL";
    riskScore: number;
    escrowAmountKobo: bigint;
    reopenedCount: number;
}): boolean {
    return (
        params.reopenedCount > 0 ||
        params.reason === "FRAUD" ||
        params.riskLevel === "CRITICAL" ||
        params.riskScore >= 80 ||
        params.escrowAmountKobo >= SECONDARY_REVIEW_ESCROW_AMOUNT_KOBO
    );
}

function nextReviewState(params: {
    requiresSecondaryReview: boolean;
    checklistCompletedAt: Date | null;
    secondaryReviewDecision: string | null;
}): DisputeReviewState {
    if (params.secondaryReviewDecision === "BLOCK") {
        return "BLOCKED";
    }
    if (params.requiresSecondaryReview && params.secondaryReviewDecision !== "APPROVE") {
        return "PENDING_SECONDARY_REVIEW";
    }
    if (params.checklistCompletedAt) {
        return "READY_FOR_FINAL_DECISION";
    }
    return "BLOCKED";
}

function computeAutoEscalationLevel(params: {
    priority: DisputePriority;
    reason: DisputeReason;
    queueTier: string;
}): DisputeEscalationLevel {
    if (
        params.priority === "CRITICAL" ||
        params.reason === "FRAUD" ||
        params.queueTier === "SENIOR_REVIEW"
    ) {
        return "L2";
    }
    if (params.priority === "HIGH") {
        return "L1";
    }
    return "NONE";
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

export interface CreateEscrowOrInviteInput {
    title: string;
    description?: string;
    amount: number; // in naira
    currency?: string;
    category?: string;
    initiatorId: string;
    initiatorRole: EscrowInitiatorRole;
    counterpartyEmail: string;
    deliveryDeadline?: Date;
    inspectionPeriod?: number;
}

export type CreateEscrowOrInviteResult =
    | {
          kind: "escrow_created";
          escrow: Awaited<ReturnType<typeof createEscrowRecord>>;
      }
    | {
          kind: "invite_sent";
          invite: {
              id: string;
              counterpartyEmail: string;
              initiatorName: string;
              initiatorRole: EscrowInitiatorRole;
              title: string;
              amountInKobo: bigint;
              currency: string;
              category: EscrowCategory;
              expiresAt: Date | null;
              sendCount: number;
          };
      };

type EscrowWriteClient = Prisma.TransactionClient | typeof db;

interface CreateEscrowRecordInput {
    title: string;
    description?: string;
    amountInKobo: bigint;
    currency: string;
    category: EscrowCategory;
    buyerId: string;
    sellerId: string;
    inspectionPeriod: number;
    deliveryDeadline?: Date;
    changedById: string;
}

function normalizeEmail(email: string) {
    return email.trim().toLowerCase();
}

function getEscrowFeePayer(escrow: { feePayer?: EscrowFeePayer | null }) {
    return resolveEscrowFeePayer(escrow.feePayer);
}

function getFundingAmountKobo(escrow: {
    amount: bigint;
    fee: bigint;
    feePayer?: EscrowFeePayer | null;
}) {
    return computeEscrowFundingAmountKobo({
        amountKobo: escrow.amount,
        feeKobo: escrow.fee,
        feePayer: getEscrowFeePayer(escrow),
    });
}

function getPayoutAmountKobo(escrow: {
    amount: bigint;
    fee: bigint;
    feePayer?: EscrowFeePayer | null;
}) {
    return computeEscrowPayoutAmountKobo({
        amountKobo: escrow.amount,
        feeKobo: escrow.fee,
        feePayer: getEscrowFeePayer(escrow),
    });
}

function getRefundBreakdown(escrow: {
    amount: bigint;
    fee: bigint;
    feePayer?: EscrowFeePayer | null;
}, options?: { refundFeeToBuyer?: boolean }) {
    return computeEscrowRefundBreakdown({
        amountKobo: escrow.amount,
        feeKobo: escrow.fee,
        feePayer: getEscrowFeePayer(escrow),
        refundFeeToBuyer: options?.refundFeeToBuyer,
    });
}

function shouldRefundFeeForSellerFault(reason: DisputeReason) {
    return reason === "FRAUD" || reason === "NON_DELIVERY";
}

async function createEscrowRecord(
    tx: EscrowWriteClient,
    input: CreateEscrowRecordInput
) {
    const fee = calculateFee(input.amountInKobo);

    return tx.escrow.create({
        data: {
            title: input.title,
            description: input.description,
            amount: input.amountInKobo,
            currency: input.currency,
            fee,
            feePayer: DEFAULT_NEW_ESCROW_FEE_PAYER,
            status: EscrowStatus.AWAITING_PAYMENT,
            category: input.category,
            buyerId: input.buyerId,
            sellerId: input.sellerId,
            inspectionPeriod: input.inspectionPeriod,
            deliveryDeadline: input.deliveryDeadline,
            expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
            paymentReference: generateReference("ESC"),
            statusHistory: {
                create: {
                    fromStatus: EscrowStatus.CREATED,
                    toStatus: EscrowStatus.AWAITING_PAYMENT,
                    changedById: input.changedById,
                    reason: "Escrow created",
                },
            },
        },
        include: {
            buyer: { select: { id: true, name: true, email: true } },
            seller: { select: { id: true, name: true, email: true } },
        },
    });
}

async function notifyEscrowCreatedFromRecord(escrow: {
    id: string;
    title: string;
    buyerId: string;
    sellerId: string;
}) {
    await notifyEscrowCreated({
        escrowId: escrow.id,
        title: escrow.title,
        buyerId: escrow.buyerId,
        sellerId: escrow.sellerId,
    });
}

/**
 * Create a new escrow transaction.
 */
export async function createEscrow(input: CreateEscrowInput) {
    const amountInKobo = BigInt(Math.round(input.amount * 100));

    // Find or lookup seller by email
    const seller = await db.user.findUnique({
        where: { email: normalizeEmail(input.sellerEmail) },
    });

    if (!seller) {
        throw new Error("Seller not found. They must register on SureDeal first.");
    }

    if (seller.id === input.buyerId) {
        throw new Error("You cannot create an escrow with yourself.");
    }

    const escrow = await createEscrowRecord(db, {
        title: input.title,
        description: input.description,
        amountInKobo,
        currency: input.currency || "NGN",
        category: (input.category as EscrowCategory) || EscrowCategory.PRODUCT,
        buyerId: input.buyerId,
        sellerId: seller.id,
        inspectionPeriod: input.inspectionPeriod || 3,
        deliveryDeadline: input.deliveryDeadline,
        changedById: input.buyerId,
    });

    await notifyEscrowCreatedFromRecord(escrow);

    return escrow;
}

export async function createEscrowOrInvite(
    input: CreateEscrowOrInviteInput
): Promise<CreateEscrowOrInviteResult> {
    const amountInKobo = BigInt(Math.round(input.amount * 100));
    const normalizedCounterpartyEmail = normalizeEmail(input.counterpartyEmail);
    const normalizedCurrency = (input.currency || "NGN").toUpperCase();
    const category =
        (input.category as EscrowCategory | undefined) || EscrowCategory.PRODUCT;

    const [initiator, counterparty] = await Promise.all([
        db.user.findUnique({
            where: { id: input.initiatorId },
            select: { id: true, email: true, name: true },
        }),
        db.user.findUnique({
            where: { email: normalizedCounterpartyEmail },
            select: { id: true, email: true },
        }),
    ]);

    if (!initiator) {
        throw new Error("Initiator account not found.");
    }

    if (normalizeEmail(initiator.email) === normalizedCounterpartyEmail) {
        throw new Error("You cannot create an escrow with yourself.");
    }

    if (counterparty) {
        const buyerId =
            input.initiatorRole === EscrowInitiatorRole.BUYER
                ? initiator.id
                : counterparty.id;
        const sellerId =
            input.initiatorRole === EscrowInitiatorRole.BUYER
                ? counterparty.id
                : initiator.id;

        const escrow = await createEscrowRecord(db, {
            title: input.title,
            description: input.description,
            amountInKobo,
            currency: normalizedCurrency,
            category,
            buyerId,
            sellerId,
            inspectionPeriod: input.inspectionPeriod || 3,
            deliveryDeadline: input.deliveryDeadline,
            changedById: initiator.id,
        });

        await notifyEscrowCreatedFromRecord(escrow);
        return { kind: "escrow_created", escrow };
    }

    const now = new Date();
    const expiresAt = new Date(
        now.getTime() + ESCROW_INVITE_EXPIRY_HOURS * 60 * 60 * 1000
    );

    const existingInvite = await db.escrowInvite.findFirst({
        where: {
            initiatorId: initiator.id,
            counterpartyEmail: normalizedCounterpartyEmail,
            status: EscrowInviteStatus.PENDING,
            OR: [{ expiresAt: null }, { expiresAt: { gt: now } }],
        },
        orderBy: { createdAt: "desc" },
    });

    const invite = existingInvite
        ? await db.escrowInvite.update({
              where: { id: existingInvite.id },
              data: {
                  title: input.title,
                  description: input.description,
                  amount: amountInKobo,
                  currency: normalizedCurrency,
                  category,
                  inspectionPeriod: input.inspectionPeriod || 3,
                  deliveryDeadline: input.deliveryDeadline,
                  expiresAt,
                  lastSentAt: now,
                  sendCount: existingInvite.sendCount + 1,
              },
          })
        : await db.escrowInvite.create({
              data: {
                  initiatorId: initiator.id,
                  initiatorRole: input.initiatorRole,
                  counterpartyEmail: normalizedCounterpartyEmail,
                  title: input.title,
                  description: input.description,
                  amount: amountInKobo,
                  currency: normalizedCurrency,
                  category,
                  inspectionPeriod: input.inspectionPeriod || 3,
                  deliveryDeadline: input.deliveryDeadline,
                  status: EscrowInviteStatus.PENDING,
                  expiresAt,
                  lastSentAt: now,
              },
          });

    return {
        kind: "invite_sent",
        invite: {
            id: invite.id,
            counterpartyEmail: invite.counterpartyEmail,
            initiatorName: initiator.name || initiator.email,
            initiatorRole: invite.initiatorRole,
            title: invite.title,
            amountInKobo: invite.amount,
            currency: invite.currency,
            category: invite.category,
            expiresAt: invite.expiresAt,
            sendCount: invite.sendCount,
        },
    };
}

export async function claimPendingEscrowInvitesForEmail(params: {
    userId: string;
    email: string;
}) {
    const normalizedEmail = normalizeEmail(params.email);
    const now = new Date();

    await db.escrowInvite.updateMany({
        where: {
            counterpartyEmail: normalizedEmail,
            status: EscrowInviteStatus.PENDING,
            expiresAt: { lte: now },
        },
        data: {
            status: EscrowInviteStatus.EXPIRED,
        },
    });

    const pendingInvites = await db.escrowInvite.findMany({
        where: {
            counterpartyEmail: normalizedEmail,
            status: EscrowInviteStatus.PENDING,
            OR: [{ expiresAt: null }, { expiresAt: { gt: now } }],
        },
        orderBy: { createdAt: "asc" },
    });

    if (pendingInvites.length === 0) {
        return { createdEscrows: [] as string[] };
    }

    const createdEscrows: Array<{
        id: string;
        title: string;
        buyerId: string;
        sellerId: string;
    }> = [];

    for (const invite of pendingInvites) {
        const created = await db.$transaction(async (tx) => {
            const currentInvite = await tx.escrowInvite.findUnique({
                where: { id: invite.id },
                select: {
                    id: true,
                    initiatorId: true,
                    initiatorRole: true,
                    title: true,
                    description: true,
                    amount: true,
                    currency: true,
                    category: true,
                    inspectionPeriod: true,
                    deliveryDeadline: true,
                    status: true,
                    expiresAt: true,
                    updatedAt: true,
                },
            });

            if (!currentInvite || currentInvite.status !== EscrowInviteStatus.PENDING) {
                return null;
            }

            if (currentInvite.expiresAt && currentInvite.expiresAt.getTime() <= Date.now()) {
                await tx.escrowInvite.update({
                    where: { id: currentInvite.id },
                    data: { status: EscrowInviteStatus.EXPIRED },
                });
                return null;
            }

            const initiator = await tx.user.findUnique({
                where: { id: currentInvite.initiatorId },
                select: { id: true },
            });

            if (!initiator || initiator.id === params.userId) {
                await tx.escrowInvite.update({
                    where: { id: currentInvite.id },
                    data: { status: EscrowInviteStatus.CANCELLED },
                });
                return null;
            }

            const claimResult = await tx.escrowInvite.updateMany({
                where: {
                    id: currentInvite.id,
                    status: EscrowInviteStatus.PENDING,
                    updatedAt: currentInvite.updatedAt,
                },
                data: {
                    status: EscrowInviteStatus.ACCEPTED,
                    claimedById: params.userId,
                    claimedAt: new Date(),
                },
            });

            if (claimResult.count !== 1) {
                return null;
            }

            const buyerId =
                currentInvite.initiatorRole === EscrowInitiatorRole.BUYER
                    ? initiator.id
                    : params.userId;
            const sellerId =
                currentInvite.initiatorRole === EscrowInitiatorRole.BUYER
                    ? params.userId
                    : initiator.id;

            return createEscrowRecord(tx, {
                title: currentInvite.title,
                description: currentInvite.description || undefined,
                amountInKobo: currentInvite.amount,
                currency: currentInvite.currency,
                category: currentInvite.category,
                buyerId,
                sellerId,
                inspectionPeriod: currentInvite.inspectionPeriod,
                deliveryDeadline: currentInvite.deliveryDeadline || undefined,
                changedById: initiator.id,
            });
        });

        if (created) {
            createdEscrows.push({
                id: created.id,
                title: created.title,
                buyerId: created.buyerId,
                sellerId: created.sellerId,
            });
        }
    }

    await Promise.all(
        createdEscrows.map((escrow) => notifyEscrowCreatedFromRecord(escrow))
    );

    return { createdEscrows: createdEscrows.map((item) => item.id) };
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
    const result = await db.$transaction(async (tx) => {
        const escrow = await tx.escrow.findUnique({
            where: { id: escrowId },
            select: {
                id: true,
                title: true,
                buyerId: true,
                sellerId: true,
                status: true,
            },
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

        const updateResult = await tx.escrow.updateMany({
            where: {
                id: escrowId,
                status: escrow.status,
            },
            data: {
                status: newStatus,
                ...timestampUpdates,
            },
        });

        if (updateResult.count !== 1) {
            throw new Error("Escrow state changed during transition. Retry the action.");
        }

        const updatedEscrow = await tx.escrow.findUnique({
            where: { id: escrowId },
        });
        if (!updatedEscrow) {
            throw new Error("Escrow not found after transition.");
        }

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

        return {
            updatedEscrow,
            escrowContext: escrow,
        };
    });

    await notifyEscrowStatusChanged({
        escrowId: result.escrowContext.id,
        title: result.escrowContext.title,
        status: newStatus,
        buyerId: result.escrowContext.buyerId,
        sellerId: result.escrowContext.sellerId,
    });

    return result.updatedEscrow;
}

/**
 * Mark an escrow as funded (called from payment webhook).
 */
export async function markEscrowFunded(
    paymentReference: string,
    externalRef: string,
    options?: {
        paidAmountKobo?: bigint;
    }
) {
    const result = await db.$transaction(async (tx) => {
        const escrow = await tx.escrow.findUnique({
            where: { paymentReference },
        });

        if (!escrow) {
            throw new Error("Escrow not found for payment reference.");
        }

        if (escrow.status !== EscrowStatus.AWAITING_PAYMENT) {
            // Idempotent - already funded
            if (escrow.status === EscrowStatus.FUNDED) {
                return {
                    escrow,
                    alreadyFunded: true,
                };
            }
            throw new Error(`Cannot fund escrow in ${escrow.status} state.`);
        }

        const updateResult = await tx.escrow.updateMany({
            where: {
                id: escrow.id,
                status: EscrowStatus.AWAITING_PAYMENT,
            },
            data: {
                status: EscrowStatus.FUNDED,
                fundedAt: new Date(),
            },
        });

        if (updateResult.count !== 1) {
            const latestEscrow = await tx.escrow.findUnique({
                where: { id: escrow.id },
            });
            if (latestEscrow?.status === EscrowStatus.FUNDED) {
                return {
                    escrow: latestEscrow,
                    alreadyFunded: true,
                };
            }
            throw new Error("Escrow state changed during funding. Retry verification.");
        }

        // Create funding transaction record when this provider reference is first seen.
        const existingFundingTx = await tx.transaction.findFirst({
            where: {
                escrowId: escrow.id,
                type: "FUNDING",
                externalRef,
            },
            select: { id: true },
        });

        const expectedFundingAmountKobo = getFundingAmountKobo(escrow);
        const paidAmountKobo = options?.paidAmountKobo;
        if (typeof paidAmountKobo === "bigint" && paidAmountKobo !== expectedFundingAmountKobo) {
            throw new Error(
                `Funding amount mismatch. Expected ${expectedFundingAmountKobo.toString()} kobo, received ${paidAmountKobo.toString()} kobo.`
            );
        }
        const settledFundingAmountKobo = paidAmountKobo ?? expectedFundingAmountKobo;

        if (!existingFundingTx) {
            const fundingTx = await tx.transaction.create({
                data: {
                    escrowId: escrow.id,
                    userId: escrow.buyerId,
                    type: "FUNDING",
                    status: "COMPLETED",
                    amount: settledFundingAmountKobo,
                    currency: escrow.currency,
                    reference: generateReference("TXN"),
                    externalRef,
                    description: `Payment for escrow: ${escrow.title}`,
                    metadata: {
                        feePayer: getEscrowFeePayer(escrow),
                        principalAmountKobo: escrow.amount.toString(),
                        feeKobo: escrow.fee.toString(),
                    },
                },
                select: { id: true },
            });

            await postEscrowLedgerJournal({
                escrowId: escrow.id,
                eventType: "FUNDING_CONFIRMED",
                idempotencyKey: fundingTx.id,
                amountKobo: escrow.amount,
                feeKobo: escrow.fee,
                feePayer: getEscrowFeePayer(escrow),
                fundingAmountKobo: settledFundingAmountKobo,
                actorId: escrow.buyerId,
                tx,
            });
        }

        await tx.escrowStatusHistory.create({
            data: {
                escrowId: escrow.id,
                fromStatus: EscrowStatus.AWAITING_PAYMENT,
                toStatus: EscrowStatus.FUNDED,
                changedById: escrow.buyerId,
                reason: "Payment confirmed via Paystack",
            },
        });

        const updatedEscrow = await tx.escrow.findUnique({
            where: { id: escrow.id },
        });
        if (!updatedEscrow) {
            throw new Error("Escrow not found after funding transition.");
        }

        return {
            escrow: updatedEscrow,
            alreadyFunded: false,
        };
    });

    if (!result.alreadyFunded) {
        await notifyEscrowFunded({
            escrowId: result.escrow.id,
            title: result.escrow.title,
            buyerId: result.escrow.buyerId,
            sellerId: result.escrow.sellerId,
            amount: result.escrow.amount.toString(),
            currency: result.escrow.currency,
        });
    }

    return result.escrow;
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

function jsonRecord(value: Prisma.JsonValue | null | undefined): Record<string, unknown> {
    if (!value || typeof value !== "object" || Array.isArray(value)) {
        return {};
    }
    return value as Record<string, unknown>;
}

async function appendDisputeEventTx(params: {
    tx: Prisma.TransactionClient;
    disputeId: string;
    actorId?: string;
    eventType: DisputeEventType;
    title: string;
    detail?: string;
    metadata?: Prisma.InputJsonValue;
}) {
    await params.tx.disputeEvent.create({
        data: {
            disputeId: params.disputeId,
            actorId: params.actorId,
            eventType: params.eventType,
            title: params.title,
            detail: params.detail,
            metadata: params.metadata,
        },
    });
}

async function pickAutoAssigneeIdTx(params: {
    tx: Prisma.TransactionClient;
    seniorOnly: boolean;
}) {
    const admins = await params.tx.user.findMany({
        where: {
            role: { in: ["TRUST_ADMIN", "SUPER_ADMIN", "ADMIN"] },
            accountState: "ACTIVE",
        },
        select: {
            id: true,
            role: true,
        },
    });

    if (admins.length === 0) {
        return null;
    }

    const seniorPool = admins.filter((admin) => admin.role === "SUPER_ADMIN" || admin.role === "ADMIN");
    const candidatePool = params.seniorOnly
        ? seniorPool.length > 0
            ? seniorPool
            : admins
        : admins;
    const candidateIds = candidatePool.map((admin) => admin.id);
    if (candidateIds.length === 0) {
        return null;
    }

    const workloads = await params.tx.dispute.groupBy({
        by: ["assignedAdminId"],
        where: {
            assignedAdminId: { in: candidateIds },
            status: { in: ["OPEN", "UNDER_REVIEW", "EVIDENCE_REQUESTED", "ESCALATED"] },
        },
        _count: { _all: true },
    });
    const loadMap = new Map<string, number>(
        workloads
            .filter((row): row is typeof row & { assignedAdminId: string } => Boolean(row.assignedAdminId))
            .map((row) => [row.assignedAdminId, row._count._all])
    );

    let selectedId: string | null = null;
    let selectedLoad = Number.MAX_SAFE_INTEGER;
    for (const candidate of candidateIds.sort()) {
        const load = loadMap.get(candidate) ?? 0;
        if (load < selectedLoad) {
            selectedLoad = load;
            selectedId = candidate;
        }
    }

    return selectedId;
}

export async function openDisputeAtomically(params: {
    escrowId: string;
    openedById: string;
    reason: DisputeReason;
    description: string;
}) {
    const result = await db.$transaction(async (tx) => {
        const escrow = await tx.escrow.findUnique({
            where: { id: params.escrowId },
            select: {
                id: true,
                title: true,
                amount: true,
                status: true,
                buyerId: true,
                sellerId: true,
            },
        });

        if (!escrow) {
            throw new Error("Escrow not found");
        }

        if (
            escrow.buyerId !== params.openedById &&
            escrow.sellerId !== params.openedById
        ) {
            throw new Error("Forbidden");
        }

        if (
            escrow.status !== EscrowStatus.FUNDED &&
            escrow.status !== EscrowStatus.DELIVERED
        ) {
            throw new Error("Cannot open a dispute on this escrow in its current state");
        }

        const existingDispute = await tx.dispute.findFirst({
            where: {
                escrowId: params.escrowId,
                status: { in: ["OPEN", "UNDER_REVIEW", "EVIDENCE_REQUESTED", "ESCALATED"] },
            },
            select: { id: true },
        });

        if (existingDispute) {
            throw new Error("There is already an open dispute on this escrow");
        }

        const updateResult = await tx.escrow.updateMany({
            where: {
                id: params.escrowId,
                status: escrow.status,
            },
            data: {
                status: EscrowStatus.DISPUTED,
            },
        });

        if (updateResult.count !== 1) {
            throw new Error("Escrow state changed during dispute creation. Retry.");
        }

        const openerRole: DisputeMessageAuthorRole =
            escrow.buyerId === params.openedById ? "BUYER" : "SELLER";
        const counterpartyId =
            escrow.buyerId === params.openedById ? escrow.sellerId : escrow.buyerId;

        const [opener, counterparty, openerPriorDisputes, counterpartyPriorDisputes] = await Promise.all([
            tx.user.findUnique({
                where: { id: params.openedById },
                select: { id: true, createdAt: true, kycStatus: true },
            }),
            tx.user.findUnique({
                where: { id: counterpartyId },
                select: { id: true, kycStatus: true },
            }),
            tx.dispute.count({ where: { openedById: params.openedById } }),
            tx.dispute.count({ where: { openedById: counterpartyId } }),
        ]);

        const openedAt = new Date();
        const sla = buildDisputeSlaSchedule(openedAt);
        const playbook = getDisputePlaybook(params.reason);
        const checklist = getDisputeEvidenceChecklist(params.reason);

        const openedByAccountAgeDays = opener
            ? Math.max(
                  0,
                  Math.floor(
                      (openedAt.getTime() - opener.createdAt.getTime()) / (24 * 60 * 60 * 1000)
                  )
              )
            : 0;

        const risk = computeDisputeRiskScore({
            escrowAmountKobo: escrow.amount,
            openedByAccountAgeDays,
            openedByKycVerified: opener?.kycStatus === "VERIFIED",
            openedByPriorDisputes: openerPriorDisputes,
            counterpartyPriorDisputes,
            counterpartyKycVerified: counterparty?.kycStatus === "VERIFIED",
        });
        const priority = computeDisputePriority({
            reason: params.reason,
            riskLevel: risk.level,
            riskScore: risk.score,
            escrowAmountKobo: escrow.amount,
        });
        const requiresSecondaryReview = shouldRequireSecondaryReview({
            reason: params.reason,
            riskLevel: risk.level,
            riskScore: risk.score,
            escrowAmountKobo: escrow.amount,
            reopenedCount: 0,
        });
        const reviewState = nextReviewState({
            requiresSecondaryReview,
            checklistCompletedAt: null,
            secondaryReviewDecision: null,
        });
        const escalationLevel = computeAutoEscalationLevel({
            priority,
            reason: params.reason,
            queueTier: risk.queueTier,
        });
        const autoRouteToSenior =
            params.reason === "FRAUD" ||
            priority === "CRITICAL" ||
            risk.queueTier === "SENIOR_REVIEW" ||
            escrow.amount >= SENIOR_REVIEW_ESCROW_AMOUNT_KOBO;
        const autoAssigneeId = await pickAutoAssigneeIdTx({
            tx,
            seniorOnly: autoRouteToSenior,
        });
        const assignedAt = autoAssigneeId ? openedAt : null;

        const dispute = await tx.dispute.create({
            data: {
                escrowId: params.escrowId,
                openedById: params.openedById,
                assignedAdminId: autoAssigneeId,
                assignedAt,
                priority,
                reason: params.reason,
                description: params.description,
                riskScore: risk.score,
                riskLevel: risk.level,
                playbookKey: playbook.key,
                queueTier: risk.queueTier,
                escalationLevel,
                escalatedAt: escalationLevel !== "NONE" ? openedAt : null,
                escalationReason:
                    escalationLevel !== "NONE"
                        ? "Auto-routed by trust policy (risk/amount/reason)."
                        : null,
                reviewState,
                requiresSecondaryReview,
                evidenceChecklist: checklist as unknown as Prisma.InputJsonValue,
                evidenceScore: 0,
                firstResponseDueAt: sla.firstResponseDueAt,
                evidenceDueAt: sla.evidenceDueAt,
                resolutionDueAt: sla.resolutionDueAt,
                lastPartyResponseAt: openedAt,
                firstAdminResponseAt: autoAssigneeId ? openedAt : null,
                metadata: {
                    queue: risk.queueTier === "SENIOR_REVIEW" ? "senior_queue" : "trust_triage",
                    openedAt: sla.openedAt.toISOString(),
                    firstResponseDueAt: sla.firstResponseDueAt.toISOString(),
                    evidenceDueAt: sla.evidenceDueAt.toISOString(),
                    resolutionDueAt: sla.resolutionDueAt.toISOString(),
                    playbookVersion: "v1",
                    playbookKey: playbook.key,
                    risk: {
                        score: risk.score,
                        level: risk.level,
                        factors: risk.factors,
                    },
                    reviewState,
                    requiresSecondaryReview,
                    escalationLevel,
                    autoAssignment: {
                        enabled: true,
                        seniorOnly: autoRouteToSenior,
                        assigneeId: autoAssigneeId,
                    },
                    auditChecklist: {
                        evidenceCollected: false,
                        partiesNotified: true,
                        adminAssigned: Boolean(autoAssigneeId),
                        outcomeCommunicated: false,
                    },
                },
            },
        });

        await tx.disputeParticipantState.createMany({
            data: [
                { disputeId: dispute.id, userId: escrow.buyerId, unreadCount: 0 },
                { disputeId: dispute.id, userId: escrow.sellerId, unreadCount: 0 },
            ],
            skipDuplicates: true,
        });

        await tx.disputeMessage.create({
            data: {
                disputeId: dispute.id,
                authorId: params.openedById,
                authorRole: openerRole,
                message: params.description,
                metadata: {
                    source: "dispute_opening_form",
                } as Prisma.InputJsonValue,
            },
        });

        await appendDisputeEventTx({
            tx,
            disputeId: dispute.id,
            actorId: params.openedById,
            eventType: "OPENED",
            title: "Dispute opened",
            detail: `Dispute opened with reason ${params.reason.replaceAll("_", " ").toLowerCase()}.`,
            metadata: {
                reason: params.reason,
                playbookKey: playbook.key,
                riskScore: risk.score,
                riskLevel: risk.level,
                queueTier: risk.queueTier,
            } as Prisma.InputJsonValue,
        });

        if (autoAssigneeId) {
            await appendDisputeEventTx({
                tx,
                disputeId: dispute.id,
                eventType: "STATUS_CHANGED",
                title: "Case auto-assigned",
                detail: "Auto-routing policy selected initial owner.",
                metadata: {
                    assigneeId: autoAssigneeId,
                    seniorOnly: autoRouteToSenior,
                } as Prisma.InputJsonValue,
            });
        }

        await tx.escrowStatusHistory.create({
            data: {
                escrowId: params.escrowId,
                fromStatus: escrow.status,
                toStatus: EscrowStatus.DISPUTED,
                changedById: params.openedById,
                reason: `Dispute opened: ${params.reason}`,
            },
        });

        return {
            dispute,
            escrow,
        };
    });

    await notifyEscrowStatusChanged({
        escrowId: result.escrow.id,
        title: result.escrow.title,
        status: EscrowStatus.DISPUTED,
        buyerId: result.escrow.buyerId,
        sellerId: result.escrow.sellerId,
    });

    return result.dispute;
}

/**
 * Initiate payout to seller for a completed/released escrow.
 * Idempotent for existing pending/completed payout transactions.
 */
export async function initiateEscrowPayout(
    escrowId: string,
    options?: {
        initiatedById?: string;
        ipAddress?: string;
        userAgent?: string;
        source?: string;
    }
) {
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

    const sellerBankAccountNo = decryptNullable(escrow.seller.bankAccountNo);
    if (!escrow.seller.bankCode || !sellerBankAccountNo) {
        throw new Error("Seller payout details are incomplete.");
    }

    const payoutAmount = getPayoutAmountKobo(escrow);
    if (payoutAmount <= 0) {
        throw new Error("Invalid payout amount for escrow.");
    }

    const riskDecision = await runRiskAssessment({
        event: "PAYOUT_INIT",
        actorId: options?.initiatedById || escrow.buyerId,
        subjectUserId: escrow.sellerId,
        amountKobo: payoutAmount,
        ipAddress: options?.ipAddress,
        userAgent: options?.userAgent,
        source: options?.source || "escrow_engine.payout",
        resourceId: escrow.id,
    });

    if (riskDecision.action !== "ALLOW") {
        throw new RiskBlockedError(
            riskDecision,
            "Payout initiation blocked by deterministic risk rules."
        );
    }

    if (await isPayoutExecutionFrozen()) {
        throw new Error("Payout execution is temporarily frozen pending reconciliation review.");
    }

    const requiredApprovals = getRequiredPayoutApprovals(payoutAmount);
    if (requiredApprovals > 0) {
        const queuedApprovalTransaction = await db.transaction.create({
            data: {
                escrowId: escrow.id,
                userId: escrow.sellerId,
                type: "PAYOUT",
                status: "PENDING",
                amount: payoutAmount,
                currency: escrow.currency,
                reference: generateReference("TXN"),
                description: `Payout queued for approval: ${escrow.title}`,
                metadata: {
                    orchestrationStatus: "AWAITING_APPROVAL",
                    approvalRequired: true,
                    requiredApprovals,
                    approvalCount: 0,
                    approverIds: [],
                    initiatedById: options?.initiatedById || escrow.buyerId,
                    attempts: 0,
                    initiatedAt: new Date().toISOString(),
                },
            },
        });

        return {
            initiated: true,
            settled: false,
            requiresApproval: true,
            payoutTransaction: queuedApprovalTransaction,
        };
    }

    const recipientCode = await createTransferRecipient({
        name: escrow.seller.name || "SureDeal Seller",
        accountNumber: sellerBankAccountNo,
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
                orchestrationStatus: payoutStatus === "COMPLETED" ? "COMPLETED" : "QUEUED",
                attempts: 0,
            },
        },
    });

    if (payoutStatus === "COMPLETED") {
        await postEscrowLedgerJournal({
            escrowId: escrow.id,
            eventType: "PAYOUT_COMPLETED",
            idempotencyKey: payoutTransaction.id,
            amountKobo: escrow.amount,
            feeKobo: escrow.fee,
            feePayer: getEscrowFeePayer(escrow),
            payoutAmountKobo: payoutAmount,
            actorId: escrow.buyerId,
        });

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
            data: {
                status: "COMPLETED",
                metadata:
                    payoutTxn.metadata && typeof payoutTxn.metadata === "object"
                        ? {
                              ...(payoutTxn.metadata as Record<string, unknown>),
                              orchestrationStatus: "COMPLETED",
                              completedAt: new Date().toISOString(),
                          }
                        : {
                              orchestrationStatus: "COMPLETED",
                              completedAt: new Date().toISOString(),
                          },
            },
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

    if (escrow) {
        await postEscrowLedgerJournal({
            escrowId: escrow.id,
            eventType: "PAYOUT_COMPLETED",
            idempotencyKey: payoutTxn.id,
            amountKobo: escrow.amount,
            feeKobo: escrow.fee,
            feePayer: getEscrowFeePayer(escrow),
            payoutAmountKobo: payoutTxn.amount,
            actorId: escrow.buyerId,
        });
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
                orchestrationStatus: "RETRY",
                attempts:
                    typeof previousMetadata.attempts === "number"
                        ? previousMetadata.attempts + 1
                        : 1,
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
    refundFeeToBuyer?: boolean;
    refundPolicy?: "PRINCIPAL_ONLY" | "PRINCIPAL_PLUS_FEE";
    disputeReason?: DisputeReason;
}) {
    const escrow = await db.escrow.findUnique({
        where: { id: params.escrowId },
        select: {
            id: true,
            title: true,
            amount: true,
            fee: true,
            feePayer: true,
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

    let effectiveDisputeReason = params.disputeReason;
    let refundFeeToBuyer = Boolean(params.refundFeeToBuyer);
    if (typeof params.refundFeeToBuyer === "undefined") {
        const latestResolvedBuyerDispute = await db.dispute.findFirst({
            where: {
                escrowId: escrow.id,
                status: "RESOLVED_BUYER",
            },
            select: {
                reason: true,
            },
            orderBy: { resolvedAt: "desc" },
        });
        if (latestResolvedBuyerDispute) {
            effectiveDisputeReason = latestResolvedBuyerDispute.reason;
            refundFeeToBuyer = shouldRefundFeeForSellerFault(
                latestResolvedBuyerDispute.reason
            );
        }
    }
    const refundPolicy =
        params.refundPolicy ?? (refundFeeToBuyer ? "PRINCIPAL_PLUS_FEE" : "PRINCIPAL_ONLY");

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
    const refundBreakdown = getRefundBreakdown(escrow, {
        refundFeeToBuyer,
    });
    if (refundBreakdown.refundAmountKobo > fundingTxn.amount) {
        throw new Error("Refund amount exceeds captured funding amount.");
    }

    let providerStatus = "pending";
    let providerRefundReference = generateReference("REFUND");
    let refundStatus: "PENDING" | "COMPLETED" | "FAILED" = "PENDING";
    let failureReason: string | undefined;

    try {
        const refund = await initiateRefund({
            transaction: providerTransactionReference,
            amount: Number(refundBreakdown.refundAmountKobo),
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
            amount: refundBreakdown.refundAmountKobo,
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
                refundPolicy,
                refundFeeToBuyer,
                refundedFeeKobo: refundBreakdown.refundedFeeKobo.toString(),
                disputeReason: effectiveDisputeReason ?? null,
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

        await postEscrowLedgerJournal({
            escrowId: escrow.id,
            eventType: "REFUND_COMPLETED",
            idempotencyKey: refundTransaction.id,
            amountKobo: escrow.amount,
            feeKobo: escrow.fee,
            feePayer: getEscrowFeePayer(escrow),
            refundAmountKobo: refundBreakdown.refundAmountKobo,
            refundedFeeKobo: refundBreakdown.refundedFeeKobo,
            actorId: params.initiatedById,
        });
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

    if (escrow) {
        const refundedFeeKobo =
            typeof previousMetadata.refundedFeeKobo === "string"
                ? (() => {
                      try {
                          return BigInt(previousMetadata.refundedFeeKobo);
                      } catch {
                          return BigInt(0);
                      }
                  })()
                : BigInt(0);
        await postEscrowLedgerJournal({
            escrowId: escrow.id,
            eventType: "REFUND_COMPLETED",
            idempotencyKey: refundTxn.id,
            amountKobo: escrow.amount,
            feeKobo: escrow.fee,
            feePayer: getEscrowFeePayer(escrow),
            refundAmountKobo: refundTxn.amount,
            refundedFeeKobo,
            actorId: escrow.buyerId,
        });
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
                    amount: true,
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

    if (params.status === "ESCALATED" && (!params.notes || params.notes.trim().length < 12)) {
        throw new Error("Escalation note must be at least 12 characters.");
    }

    const now = new Date();
    const previousMetadata = jsonRecord(dispute.metadata);
    const previousChecklist = jsonRecord(previousMetadata.auditChecklist as Prisma.JsonValue);
    const reminderState = jsonRecord(previousMetadata.reminders as Prisma.JsonValue);

    const updatedDispute = await db.$transaction(async (tx) => {
        const updated = await tx.dispute.update({
            where: { id: dispute.id },
            data: {
                status: params.status,
                adminNotes: params.notes,
                queueTier: params.status === "ESCALATED" ? "SENIOR_REVIEW" : dispute.queueTier,
                escalationLevel:
                    params.status === "ESCALATED"
                        ? dispute.escalationLevel === "NONE"
                            ? "L1"
                            : dispute.escalationLevel
                        : dispute.escalationLevel,
                escalatedById: params.status === "ESCALATED" ? params.adminId : dispute.escalatedById,
                escalatedAt: params.status === "ESCALATED" ? now : dispute.escalatedAt,
                escalationReason:
                    params.status === "ESCALATED"
                        ? params.notes?.trim() || "Escalated for priority trust handling."
                        : dispute.escalationReason,
                reviewState:
                    params.status === "ESCALATED"
                        ? nextReviewState({
                              requiresSecondaryReview: dispute.requiresSecondaryReview,
                              checklistCompletedAt: dispute.checklistCompletedAt,
                              secondaryReviewDecision: dispute.secondaryReviewDecision,
                          })
                        : dispute.reviewState,
                lastAdminResponseAt: now,
                firstAdminResponseAt: dispute.firstAdminResponseAt ?? now,
                evidenceDueAt:
                    params.status === "EVIDENCE_REQUESTED"
                        ? new Date(now.getTime() + 48 * 60 * 60 * 1000)
                        : dispute.evidenceDueAt,
                resolutionDueAt:
                    params.status === "ESCALATED"
                        ? new Date(now.getTime() + 24 * 60 * 60 * 1000)
                        : dispute.resolutionDueAt,
                metadata: {
                    ...previousMetadata,
                    lastAdminResponseAt: now.toISOString(),
                    lastAdminStatus: params.status,
                    escalatedAt:
                        params.status === "ESCALATED"
                            ? now.toISOString()
                            : previousMetadata.escalatedAt,
                    reminders: {
                        ...reminderState,
                        evidenceReminderSent:
                            params.status === "EVIDENCE_REQUESTED"
                                ? false
                                : reminderState.evidenceReminderSent,
                        resolutionReminderSent:
                            params.status === "ESCALATED"
                                ? false
                                : reminderState.resolutionReminderSent,
                    },
                    auditChecklist: {
                        ...previousChecklist,
                        adminAssigned: true,
                    },
                } as Prisma.InputJsonValue,
            },
        });

        await appendDisputeEventTx({
            tx,
            disputeId: dispute.id,
            actorId: params.adminId,
            eventType: params.status === "ESCALATED" ? "ESCALATED" : "STATUS_CHANGED",
            title:
                params.status === "UNDER_REVIEW"
                    ? "Dispute moved to under review"
                    : params.status === "EVIDENCE_REQUESTED"
                      ? "Additional evidence requested"
                      : "Dispute escalated to senior review",
            detail: params.notes?.trim() || undefined,
            metadata: {
                previousStatus: dispute.status,
                nextStatus: params.status,
                queueTier: updated.queueTier,
            } as Prisma.InputJsonValue,
        });

        if (params.notes?.trim()) {
            await tx.disputeMessage.create({
                data: {
                    disputeId: dispute.id,
                    authorId: params.adminId,
                    authorRole: "ADMIN",
                    message: params.notes.trim(),
                    metadata: {
                        kind: "status_update_note",
                        status: params.status,
                    } as Prisma.InputJsonValue,
                },
            });
        }

        return updated;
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

export async function bulkAssignDisputesByAdmin(params: {
    disputeIds: string[];
    assigneeId: string | null;
    adminId: string;
}) {
    const uniqueIds = [...new Set(params.disputeIds.filter((id) => id.trim().length > 0))];
    if (uniqueIds.length === 0) {
        throw new Error("At least one dispute id is required.");
    }

    let assignee:
        | {
              id: string;
              role: string;
          }
        | null = null;

    if (params.assigneeId) {
        assignee = await db.user.findUnique({
            where: { id: params.assigneeId },
            select: { id: true, role: true },
        });
        if (!assignee || !hasAdminPermission(assignee.role, "DISPUTE_MANAGE")) {
            throw new Error("Assignee must be an admin with DISPUTE_MANAGE permission.");
        }
    }

    const now = new Date();
    const affected = await db.$transaction(async (tx) => {
        const disputes = await tx.dispute.findMany({
            where: { id: { in: uniqueIds } },
            select: {
                id: true,
                status: true,
                assignedAdminId: true,
                firstAdminResponseAt: true,
            },
        });

        const openStatuses: DisputeStatus[] = ["OPEN", "UNDER_REVIEW", "EVIDENCE_REQUESTED", "ESCALATED"];
        const eligible = disputes.filter((dispute) => openStatuses.includes(dispute.status));
        for (const dispute of eligible) {
            await tx.dispute.update({
                where: { id: dispute.id },
                data: {
                    assignedAdminId: assignee?.id ?? null,
                    assignedAt: assignee ? now : null,
                    lastAdminResponseAt: assignee ? now : undefined,
                    firstAdminResponseAt:
                        assignee && !dispute.firstAdminResponseAt
                            ? now
                            : dispute.firstAdminResponseAt,
                },
            });

            await appendDisputeEventTx({
                tx,
                disputeId: dispute.id,
                actorId: params.adminId,
                eventType: "STATUS_CHANGED",
                title: assignee ? "Case assigned" : "Case unassigned",
                detail: assignee
                    ? `Assigned to ${assignee.id}.`
                    : "Removed current assignee.",
                metadata: {
                    previousAssigneeId: dispute.assignedAdminId,
                    nextAssigneeId: assignee?.id ?? null,
                } as Prisma.InputJsonValue,
            });
        }

        return eligible.length;
    });

    return {
        assignedToId: assignee?.id ?? null,
        affectedCount: affected,
    };
}

export async function escalateDisputeByAdmin(params: {
    disputeId: string;
    level: "L1" | "L2" | "LEGAL_OPS";
    reason: string;
    adminId: string;
}) {
    const reason = params.reason.trim();
    if (reason.length < 12) {
        throw new Error("Escalation reason must be at least 12 characters.");
    }

    const dispute = await db.dispute.findUnique({
        where: { id: params.disputeId },
        include: {
            escrow: {
                select: {
                    id: true,
                    title: true,
                    buyerId: true,
                    sellerId: true,
                    amount: true,
                },
            },
        },
    });
    if (!dispute) {
        throw new Error("Dispute not found.");
    }

    const openStatuses: DisputeStatus[] = ["OPEN", "UNDER_REVIEW", "EVIDENCE_REQUESTED", "ESCALATED"];
    if (!openStatuses.includes(dispute.status)) {
        throw new Error(`Dispute cannot be escalated from status ${dispute.status}.`);
    }

    const levelRank: Record<DisputeEscalationLevel, number> = {
        NONE: 0,
        L1: 1,
        L2: 2,
        LEGAL_OPS: 3,
    };
    if (levelRank[params.level] <= levelRank[dispute.escalationLevel]) {
        throw new Error("Escalation level must move forward.");
    }

    const now = new Date();
    const requiresSecondaryReview =
        dispute.requiresSecondaryReview || params.level === "L2" || params.level === "LEGAL_OPS";
    const reviewState = nextReviewState({
        requiresSecondaryReview,
        checklistCompletedAt: dispute.checklistCompletedAt,
        secondaryReviewDecision: dispute.secondaryReviewDecision,
    });
    const priority: DisputePriority =
        params.level === "LEGAL_OPS" ? "CRITICAL" : dispute.priority === "CRITICAL" ? "CRITICAL" : "HIGH";
    const previousMetadata = jsonRecord(dispute.metadata);

    const updated = await db.$transaction(async (tx) => {
        const next = await tx.dispute.update({
            where: { id: dispute.id },
            data: {
                status: "ESCALATED",
                queueTier: params.level === "L1" ? dispute.queueTier : "SENIOR_REVIEW",
                escalationLevel: params.level,
                escalationReason: reason,
                escalatedAt: now,
                escalatedById: params.adminId,
                reviewState,
                priority,
                requiresSecondaryReview,
                adminNotes: reason,
                lastAdminResponseAt: now,
                firstAdminResponseAt: dispute.firstAdminResponseAt ?? now,
                metadata: {
                    ...previousMetadata,
                    escalation: {
                        level: params.level,
                        reason,
                        escalatedById: params.adminId,
                        escalatedAt: now.toISOString(),
                    },
                    reviewState,
                    requiresSecondaryReview,
                } as Prisma.InputJsonValue,
            },
        });

        await appendDisputeEventTx({
            tx,
            disputeId: dispute.id,
            actorId: params.adminId,
            eventType: "ESCALATED",
            title: `Escalated to ${params.level}`,
            detail: reason,
            metadata: {
                previousLevel: dispute.escalationLevel,
                nextLevel: params.level,
                reviewState,
            } as Prisma.InputJsonValue,
        });

        await tx.disputeMessage.create({
            data: {
                disputeId: dispute.id,
                authorId: params.adminId,
                authorRole: "ADMIN",
                message: reason,
                metadata: {
                    kind: "escalation_note",
                    level: params.level,
                } as Prisma.InputJsonValue,
            },
        });

        return next;
    });

    await notifyUsers([
        {
            userId: dispute.escrow.buyerId,
            type: "SYSTEM",
            title: "Dispute escalated",
            message: `Your dispute for "${dispute.escrow.title}" was escalated (${params.level}) for deeper review.`,
            link: `/dashboard/escrows/${dispute.escrow.id}`,
            metadata: {
                disputeId: dispute.id,
                escalationLevel: params.level,
            },
        },
        {
            userId: dispute.escrow.sellerId,
            type: "SYSTEM",
            title: "Dispute escalated",
            message: `Your dispute for "${dispute.escrow.title}" was escalated (${params.level}) for deeper review.`,
            link: `/dashboard/escrows/${dispute.escrow.id}`,
            metadata: {
                disputeId: dispute.id,
                escalationLevel: params.level,
            },
        },
    ]);

    return updated;
}

export async function submitDisputeSecondaryReview(params: {
    disputeId: string;
    decision: "APPROVE" | "BLOCK";
    note: string;
    adminId: string;
}) {
    const note = params.note.trim();
    if (note.length < 8) {
        throw new Error("Secondary review note must be at least 8 characters.");
    }

    const dispute = await db.dispute.findUnique({
        where: { id: params.disputeId },
        select: {
            id: true,
            status: true,
            assignedAdminId: true,
            requiresSecondaryReview: true,
            checklistCompletedAt: true,
            secondaryReviewDecision: true,
            firstAdminResponseAt: true,
            reviewState: true,
        },
    });
    if (!dispute) {
        throw new Error("Dispute not found.");
    }
    if (!dispute.requiresSecondaryReview) {
        throw new Error("This dispute does not require secondary review.");
    }
    if (dispute.assignedAdminId && dispute.assignedAdminId === params.adminId) {
        throw new Error("Secondary review must be completed by a different admin.");
    }

    const openStatuses: DisputeStatus[] = ["OPEN", "UNDER_REVIEW", "EVIDENCE_REQUESTED", "ESCALATED"];
    if (!openStatuses.includes(dispute.status)) {
        throw new Error(`Dispute cannot receive secondary review in status ${dispute.status}.`);
    }

    const now = new Date();
    const reviewState = nextReviewState({
        requiresSecondaryReview: true,
        checklistCompletedAt: dispute.checklistCompletedAt,
        secondaryReviewDecision: params.decision,
    });

    const updated = await db.$transaction(async (tx) => {
        const next = await tx.dispute.update({
            where: { id: dispute.id },
            data: {
                secondaryReviewerId: params.adminId,
                secondaryReviewDecision: params.decision,
                secondaryReviewNote: note,
                secondaryReviewCompletedAt: now,
                reviewState,
                lastAdminResponseAt: now,
                firstAdminResponseAt: dispute.firstAdminResponseAt ?? now,
            },
        });

        await appendDisputeEventTx({
            tx,
            disputeId: dispute.id,
            actorId: params.adminId,
            eventType: "STATUS_CHANGED",
            title:
                params.decision === "APPROVE"
                    ? "Secondary review approved"
                    : "Secondary review blocked resolution",
            detail: note,
            metadata: {
                decision: params.decision,
                reviewState,
            } as Prisma.InputJsonValue,
        });

        await tx.disputeMessage.create({
            data: {
                disputeId: dispute.id,
                authorId: params.adminId,
                authorRole: "ADMIN",
                message: note,
                metadata: {
                    kind: "secondary_review",
                    decision: params.decision,
                } as Prisma.InputJsonValue,
            },
        });

        return next;
    });

    return updated;
}

export async function completeDisputeDecisionChecklist(params: {
    disputeId: string;
    timelineIntegrity: boolean;
    evidenceCompleteness: boolean;
    kycStatusVerified: boolean;
    payoutHoldChecked: boolean;
    note?: string;
    adminId: string;
}) {
    const dispute = await db.dispute.findUnique({
        where: { id: params.disputeId },
        select: {
            id: true,
            status: true,
            requiresSecondaryReview: true,
            secondaryReviewDecision: true,
            firstAdminResponseAt: true,
        },
    });
    if (!dispute) {
        throw new Error("Dispute not found.");
    }

    const openStatuses: DisputeStatus[] = ["OPEN", "UNDER_REVIEW", "EVIDENCE_REQUESTED", "ESCALATED"];
    if (!openStatuses.includes(dispute.status)) {
        throw new Error(`Checklist cannot be updated for status ${dispute.status}.`);
    }

    const completed =
        params.timelineIntegrity &&
        params.evidenceCompleteness &&
        params.kycStatusVerified &&
        params.payoutHoldChecked;
    const now = new Date();
    const checklistCompletion = {
        timelineIntegrity: params.timelineIntegrity,
        evidenceCompleteness: params.evidenceCompleteness,
        kycStatusVerified: params.kycStatusVerified,
        payoutHoldChecked: params.payoutHoldChecked,
        completed,
        updatedById: params.adminId,
        updatedAt: now.toISOString(),
    } as Prisma.InputJsonValue;
    const reviewState = nextReviewState({
        requiresSecondaryReview: dispute.requiresSecondaryReview,
        checklistCompletedAt: completed ? now : null,
        secondaryReviewDecision: dispute.secondaryReviewDecision,
    });

    const updated = await db.$transaction(async (tx) => {
        const next = await tx.dispute.update({
            where: { id: dispute.id },
            data: {
                checklistCompletion,
                checklistCompletedAt: completed ? now : null,
                reviewState,
                lastAdminResponseAt: now,
                firstAdminResponseAt: dispute.firstAdminResponseAt ?? now,
            },
        });

        await appendDisputeEventTx({
            tx,
            disputeId: dispute.id,
            actorId: params.adminId,
            eventType: "STATUS_CHANGED",
            title: completed
                ? "Decision checklist completed"
                : "Decision checklist updated (incomplete)",
            detail: params.note?.trim() || undefined,
            metadata: {
                checklistCompletion,
                reviewState,
            } as Prisma.InputJsonValue,
        });

        if (params.note?.trim()) {
            await tx.disputeMessage.create({
                data: {
                    disputeId: dispute.id,
                    authorId: params.adminId,
                    authorRole: "ADMIN",
                    message: params.note.trim(),
                    metadata: {
                        kind: "checklist_note",
                        completed,
                    } as Prisma.InputJsonValue,
                },
            });
        }

        return next;
    });

    return updated;
}

/**
 * Reopen a resolved/closed dispute thread for additional investigation.
 * This does not reverse financial side effects; it only re-opens case communication.
 */
export async function reopenDisputeByAdmin(params: {
    disputeId: string;
    adminId: string;
    note: string;
}) {
    const note = params.note.trim();
    if (note.length < 12) {
        throw new Error("Reopen note must be at least 12 characters.");
    }

    const dispute = await db.dispute.findUnique({
        where: { id: params.disputeId },
        include: {
            escrow: {
                select: {
                    id: true,
                    title: true,
                    amount: true,
                    buyerId: true,
                    sellerId: true,
                },
            },
        },
    });

    if (!dispute) {
        throw new Error("Dispute not found.");
    }

    const reopenableStatuses: DisputeStatus[] = [
        "RESOLVED_BUYER",
        "RESOLVED_SELLER",
        "CLOSED",
    ];
    if (!reopenableStatuses.includes(dispute.status)) {
        throw new Error(`Dispute cannot be reopened from status ${dispute.status}.`);
    }

    const now = new Date();
    const previousMetadata = jsonRecord(dispute.metadata);
    const reopenedCount = dispute.reopenedCount + 1;
    const requiresSecondaryReview = shouldRequireSecondaryReview({
        reason: dispute.reason,
        riskLevel: dispute.riskLevel,
        riskScore: dispute.riskScore,
        escrowAmountKobo: dispute.escrow.amount,
        reopenedCount,
    });
    const reviewState = nextReviewState({
        requiresSecondaryReview,
        checklistCompletedAt: null,
        secondaryReviewDecision: null,
    });

    const reopened = await db.$transaction(async (tx) => {
        const updated = await tx.dispute.update({
            where: { id: dispute.id },
            data: {
                status: "UNDER_REVIEW",
                adminNotes: note,
                priority: dispute.priority === "CRITICAL" ? "CRITICAL" : "HIGH",
                reviewState,
                reopenedCount,
                requiresSecondaryReview,
                secondaryReviewerId: null,
                secondaryReviewDecision: null,
                secondaryReviewCompletedAt: null,
                secondaryReviewNote: null,
                checklistCompletedAt: null,
                checklistCompletion: Prisma.JsonNull,
                lastAdminResponseAt: now,
                firstAdminResponseAt: dispute.firstAdminResponseAt ?? now,
                resolvedAt: null,
                metadata: {
                    ...previousMetadata,
                    reopenedAt: now.toISOString(),
                    reopenedById: params.adminId,
                    reopenedFromStatus: dispute.status,
                    reopenedCount,
                    requiresSecondaryReview,
                    reviewState,
                } as Prisma.InputJsonValue,
            },
        });

        await appendDisputeEventTx({
            tx,
            disputeId: dispute.id,
            actorId: params.adminId,
            eventType: "REOPENED",
            title: "Dispute reopened",
            detail: note,
            metadata: {
                previousStatus: dispute.status,
                reopenedById: params.adminId,
            } as Prisma.InputJsonValue,
        });

        await tx.disputeMessage.create({
            data: {
                disputeId: dispute.id,
                authorId: params.adminId,
                authorRole: "ADMIN",
                message: note,
                metadata: {
                    kind: "reopen_note",
                } as Prisma.InputJsonValue,
            },
        });

        await tx.disputeParticipantState.createMany({
            data: [
                { disputeId: dispute.id, userId: dispute.escrow.buyerId, unreadCount: 0 },
                { disputeId: dispute.id, userId: dispute.escrow.sellerId, unreadCount: 0 },
            ],
            skipDuplicates: true,
        });

        return updated;
    });

    await notifyUsers([
        {
            userId: dispute.escrow.buyerId,
            type: "SYSTEM",
            title: "Dispute reopened",
            message: `Dispute on escrow "${dispute.escrow.title}" has been reopened for additional review.`,
            link: `/dashboard/escrows/${dispute.escrow.id}`,
            metadata: {
                disputeId: dispute.id,
            },
        },
        {
            userId: dispute.escrow.sellerId,
            type: "SYSTEM",
            title: "Dispute reopened",
            message: `Dispute on escrow "${dispute.escrow.title}" has been reopened for additional review.`,
            link: `/dashboard/escrows/${dispute.escrow.id}`,
            metadata: {
                disputeId: dispute.id,
            },
        },
    ]);

    return reopened;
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

    if (dispute.reviewState !== "READY_FOR_FINAL_DECISION") {
        throw new Error(
            "Dispute is not ready for final decision. Complete checklist and secondary review gates first."
        );
    }

    const checklist = jsonRecord(dispute.checklistCompletion as Prisma.JsonValue);
    const checklistSatisfied =
        checklist.timelineIntegrity === true &&
        checklist.evidenceCompleteness === true &&
        checklist.kycStatusVerified === true &&
        checklist.payoutHoldChecked === true;
    if (!checklistSatisfied || !dispute.checklistCompletedAt) {
        throw new Error("Decision checklist is incomplete.");
    }

    if (dispute.requiresSecondaryReview && dispute.secondaryReviewDecision !== "APPROVE") {
        throw new Error("Secondary review approval is required before resolving this dispute.");
    }

    const transitionTarget =
        params.decision === "RESOLVED_SELLER"
            ? EscrowStatus.RESOLVED_RELEASE
            : EscrowStatus.RESOLVED_REFUND;
    const playbook = getDisputePlaybook(dispute.reason);
    const decisionAligned = isDecisionAlignedToPlaybook({
        reason: dispute.reason,
        decision: params.decision,
    });
    if (!decisionAligned && (!params.notes || params.notes.trim().length < 40)) {
        throw new Error(
            "Decision overrides playbook guidance. Provide at least 40 characters explaining rationale."
        );
    }
    const now = new Date();

    const result = await db.$transaction(async (tx) => {
        const evidenceRows = await tx.evidence.findMany({
            where: { disputeId: dispute.id },
            select: { evidenceType: true, fileType: true },
        });
        const normalizedEvidenceTypes = evidenceRows.map((row) => {
            if (row.evidenceType && row.evidenceType.trim().length > 0) {
                return row.evidenceType.trim().toUpperCase();
            }
            return row.fileType.startsWith("image/") ? "SUPPORTING_MEDIA" : "ORDER_PROOF";
        });
        const evidenceQuality = scoreEvidenceCompleteness({
            reason: dispute.reason,
            uploadedEvidenceTypes: normalizedEvidenceTypes,
        });
        const previousMetadata = jsonRecord(dispute.metadata);
        const previousChecklist = jsonRecord(previousMetadata.auditChecklist as Prisma.JsonValue);
        const resolutionHours = Math.max(
            0,
            Number(((now.getTime() - dispute.createdAt.getTime()) / (60 * 60 * 1000)).toFixed(2))
        );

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
                lastAdminResponseAt: now,
                firstAdminResponseAt: dispute.firstAdminResponseAt ?? now,
                evidenceScore: evidenceQuality.score,
                metadata: {
                    ...previousMetadata,
                    resolvedById: params.adminId,
                    outcomePlaybook:
                        params.decision === "RESOLVED_SELLER"
                            ? "RELEASE_TO_SELLER"
                            : "REFUND_TO_BUYER",
                    outcomeCommunicatedAt: now.toISOString(),
                    decisionMatrix: {
                        playbookKey: playbook.key,
                        recommendedDecision: playbook.recommendedDecision,
                        decisionAligned,
                        override: !decisionAligned,
                    },
                    qualityLoop: {
                        resolutionHours,
                        evidenceScore: evidenceQuality.score,
                        missingRequiredEvidence: evidenceQuality.missingRequired,
                        reviewStateAtDecision: dispute.reviewState,
                        secondaryReviewDecision: dispute.secondaryReviewDecision,
                    },
                    auditChecklist: {
                        ...previousChecklist,
                        outcomeCommunicated: true,
                        evidenceCollected: evidenceQuality.score >= 100,
                    },
                } as Prisma.InputJsonValue,
            },
        });

        const escrowUpdateResult = await tx.escrow.updateMany({
            where: {
                id: dispute.escrowId,
                status: dispute.escrow.status,
            },
            data: {
                status: transitionTarget,
            },
        });

        if (escrowUpdateResult.count !== 1) {
            throw new Error("Escrow state changed during dispute resolution. Retry.");
        }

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

        await appendDisputeEventTx({
            tx,
            disputeId: dispute.id,
            actorId: params.adminId,
            eventType: "RESOLVED",
            title:
                params.decision === "RESOLVED_SELLER"
                    ? "Resolved in favor of seller"
                    : "Resolved in favor of buyer",
            detail: params.notes?.trim() || undefined,
            metadata: {
                decision: params.decision,
                playbookKey: playbook.key,
                decisionAligned,
                evidenceScore: evidenceQuality.score,
            } as Prisma.InputJsonValue,
        });

        if (params.notes?.trim()) {
            await tx.disputeMessage.create({
                data: {
                    disputeId: dispute.id,
                    authorId: params.adminId,
                    authorRole: "ADMIN",
                    message: params.notes.trim(),
                    metadata: {
                        kind: "resolution_note",
                        decision: params.decision,
                    } as Prisma.InputJsonValue,
                },
            });
        }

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
    let refundPolicy: "PRINCIPAL_ONLY" | "PRINCIPAL_PLUS_FEE" | null = null;

    if (params.decision === "RESOLVED_SELLER") {
        try {
            const payoutResult = await initiateEscrowPayout(dispute.escrowId, {
                initiatedById: params.adminId,
                source: "dispute.resolve.seller",
            });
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
            const refundFeeToBuyer = shouldRefundFeeForSellerFault(dispute.reason);
            refundPolicy = refundFeeToBuyer ? "PRINCIPAL_PLUS_FEE" : "PRINCIPAL_ONLY";
            const refundResult = await initiateEscrowRefund({
                escrowId: dispute.escrowId,
                initiatedById: params.adminId,
                reason: params.notes,
                refundFeeToBuyer,
                refundPolicy,
                disputeReason: dispute.reason,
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
        refundPolicy,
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
        q?: string;
        includeAll?: boolean;
        userIdFilter?: string;
    } = {}
) {
    const {
        status,
        role = "both",
        page = 1,
        limit = 10,
        q,
        includeAll = false,
        userIdFilter,
    } = options;
    const skip = (page - 1) * limit;

    const whereClauses: Prisma.EscrowWhereInput[] = [];

    if (includeAll) {
        if (userIdFilter) {
            whereClauses.push({
                OR: [{ buyerId: userIdFilter }, { sellerId: userIdFilter }],
            });
        }
    } else {
        const roleScope: Prisma.EscrowWhereInput =
            role === "buyer"
                ? { buyerId: userId }
                : role === "seller"
                  ? { sellerId: userId }
                  : { OR: [{ buyerId: userId }, { sellerId: userId }] };

        whereClauses.push(roleScope);
    }

    if (status) {
        whereClauses.push({ status });
    }

    if (q) {
        whereClauses.push({
            OR: [
                { title: { contains: q, mode: "insensitive" } },
                { description: { contains: q, mode: "insensitive" } },
                {
                    buyer: {
                        OR: [
                            { name: { contains: q, mode: "insensitive" } },
                            { email: { contains: q, mode: "insensitive" } },
                        ],
                    },
                },
                {
                    seller: {
                        OR: [
                            { name: { contains: q, mode: "insensitive" } },
                            { email: { contains: q, mode: "insensitive" } },
                        ],
                    },
                },
            ],
        });
    }

    const where: Prisma.EscrowWhereInput =
        whereClauses.length === 0
            ? {}
            : whereClauses.length === 1
              ? whereClauses[0]
              : { AND: whereClauses };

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
        totalPages: Math.max(1, Math.ceil(total / limit)),
    };
}


