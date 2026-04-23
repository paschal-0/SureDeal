import { Prisma, Transaction } from "@prisma/client";
import { db } from "./db";
import { decryptNullable } from "./encryption";
import { settleEscrowFromTransferWebhook } from "./escrow-engine";
import { logger } from "./logger";
import { sendOpsAlert } from "./ops-alert";
import { createTransferRecipient, initiateTransfer, verifyTransfer } from "./payments";
import { getPayoutMaxRetryAttempts, getRequiredPayoutApprovals } from "./payout-policy";
import { generateReference } from "./utils";

type PayoutOrchestrationStatus =
  | "AWAITING_APPROVAL"
  | "QUEUED"
  | "RETRY"
  | "DEAD_LETTER"
  | "COMPLETED";

function toMetadataObject(value: Prisma.JsonValue | null): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  return value as Record<string, unknown>;
}

function asNumber(value: unknown, fallback = 0) {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string") {
    const parsed = Number.parseInt(value, 10);
    if (Number.isFinite(parsed)) return parsed;
  }
  return fallback;
}

function getStatus(value: Record<string, unknown>): PayoutOrchestrationStatus {
  const candidate = value.orchestrationStatus;
  if (
    candidate === "AWAITING_APPROVAL" ||
    candidate === "QUEUED" ||
    candidate === "RETRY" ||
    candidate === "DEAD_LETTER" ||
    candidate === "COMPLETED"
  ) {
    return candidate;
  }
  return "QUEUED";
}

function retryDelayMs(attempt: number) {
  const bounded = Math.min(Math.max(attempt, 1), 6);
  return 2 ** bounded * 60 * 1000;
}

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

function nextRetryAtIso(attempt: number, now: Date) {
  return new Date(now.getTime() + retryDelayMs(attempt)).toISOString();
}

export interface PayoutApprovalResult {
  payout: Transaction;
  dispatched: boolean;
  approvalCount: number;
  requiredApprovals: number;
  approvalsRemaining: number;
}

export async function approveAndDispatchQueuedPayout(params: {
  payoutTransactionId: string;
  approverId: string;
  note?: string;
}): Promise<PayoutApprovalResult> {
  const approvalStage = await db.$transaction(async (tx) => {
    const payout = await tx.transaction.findUnique({
      where: { id: params.payoutTransactionId },
      include: {
        payoutApprovals: {
          select: { approverId: true },
          orderBy: { createdAt: "asc" },
        },
        escrow: {
          include: {
            seller: {
              select: {
                name: true,
                bankCode: true,
                bankAccountNo: true,
              },
            },
          },
        },
      },
    });

    if (!payout || payout.type !== "PAYOUT") {
      throw new Error("Queued payout transaction not found.");
    }

    if (!payout.escrow) {
      throw new Error("Escrow context missing for payout.");
    }

    const metadata = toMetadataObject(payout.metadata);
    const status = getStatus(metadata);
    if (status !== "AWAITING_APPROVAL") {
      throw new Error("Payout is not awaiting approval.");
    }

    const initiatedById =
      typeof metadata.initiatedById === "string" ? metadata.initiatedById : undefined;
    if (initiatedById && initiatedById === params.approverId) {
      throw new Error("Maker-checker violation: approver must differ from initiator.");
    }

    const alreadyApproved = payout.payoutApprovals.some(
      (approval) => approval.approverId === params.approverId
    );
    if (alreadyApproved) {
      throw new Error("Approver already approved this payout.");
    }

    await tx.payoutApproval.create({
      data: {
        transactionId: payout.id,
        approverId: params.approverId,
        note: params.note,
      },
    });

    const approvals = await tx.payoutApproval.findMany({
      where: { transactionId: payout.id },
      select: { approverId: true },
      orderBy: { createdAt: "asc" },
    });

    const approvalCount = approvals.length;
    const requiredApprovals = Math.max(
      1,
      asNumber(metadata.requiredApprovals, getRequiredPayoutApprovals(payout.amount))
    );
    const approverIds = [...new Set(approvals.map((entry) => entry.approverId))];
    const nextMetadata = {
      ...metadata,
      requiredApprovals,
      approvalCount,
      approverIds,
      lastApprovalAt: new Date().toISOString(),
      lastApproverId: params.approverId,
      approvalNote: params.note,
    };

    if (approvalCount < requiredApprovals) {
      const queued = await tx.transaction.update({
        where: { id: payout.id },
        data: {
          metadata: {
            ...nextMetadata,
            orchestrationStatus: "AWAITING_APPROVAL",
          },
        },
      });

      return {
        mode: "awaiting" as const,
        payout: queued,
        escrowTitle: payout.escrow.title,
        seller: payout.escrow.seller,
        requiredApprovals,
        approvalCount,
      };
    }

    const releaseReady = await tx.transaction.update({
      where: { id: payout.id },
      data: {
        metadata: {
          ...nextMetadata,
          orchestrationStatus: "QUEUED",
          approvedAt: new Date().toISOString(),
          approvedById: params.approverId,
        },
      },
    });

    return {
      mode: "dispatch" as const,
      payout: releaseReady,
      escrowTitle: payout.escrow.title,
      seller: payout.escrow.seller,
      requiredApprovals,
      approvalCount,
    };
  });

  if (approvalStage.mode === "awaiting") {
    return {
      payout: approvalStage.payout,
      dispatched: false,
      approvalCount: approvalStage.approvalCount,
      requiredApprovals: approvalStage.requiredApprovals,
      approvalsRemaining: Math.max(
        0,
        approvalStage.requiredApprovals - approvalStage.approvalCount
      ),
    };
  }

  const sellerBankAccountNo = decryptNullable(approvalStage.seller.bankAccountNo);
  if (!approvalStage.seller.bankCode || !sellerBankAccountNo) {
    throw new Error("Seller payout details are incomplete.");
  }

  const recipientCode = await createTransferRecipient({
    name: approvalStage.seller.name || "SureDeal Seller",
    accountNumber: sellerBankAccountNo,
    bankCode: approvalStage.seller.bankCode,
  });

  const payoutReference = generateReference("PAYOUT");
  const transfer = await initiateTransfer({
    recipientCode,
    amount: Number(approvalStage.payout.amount),
    reference: payoutReference,
    reason: `Escrow payout for ${approvalStage.escrowTitle}`,
  });

  const transferCompleted = transfer.status === "success";
  const metadata = toMetadataObject(approvalStage.payout.metadata);
  const updated = await db.transaction.update({
    where: { id: approvalStage.payout.id },
    data: {
      externalRef: transfer.reference,
      status: transferCompleted ? "COMPLETED" : "PENDING",
      metadata: {
        ...metadata,
        orchestrationStatus: transferCompleted ? "COMPLETED" : "QUEUED",
        attempts: asNumber(metadata.attempts, 0),
        transferCode: transfer.transferCode,
        recipientCode,
      },
    },
  });

  if (transferCompleted) {
    await settleEscrowFromTransferWebhook(transfer.reference);
  }

  return {
    payout: updated,
    dispatched: true,
    approvalCount: approvalStage.approvalCount,
    requiredApprovals: approvalStage.requiredApprovals,
    approvalsRemaining: 0,
  };
}

export async function processPayoutOrchestrationQueue(options?: {
  limit?: number;
  now?: Date;
}) {
  const limit = options?.limit ?? 50;
  const now = options?.now ?? new Date();
  const maxRetries = getPayoutMaxRetryAttempts();

  const pending = await db.transaction.findMany({
    where: {
      type: "PAYOUT",
      status: "PENDING",
      externalRef: { not: null },
    },
    take: limit,
    orderBy: { createdAt: "asc" },
  });

  let checked = 0;
  let completed = 0;
  let retried = 0;
  let deadLettered = 0;
  const errors: string[] = [];

  for (const payout of pending) {
    if (!payout.externalRef) continue;
    checked += 1;
    const metadata = toMetadataObject(payout.metadata);
    const status = getStatus(metadata);
    if (status === "AWAITING_APPROVAL" || status === "DEAD_LETTER") {
      continue;
    }

    const nextRetryAt = metadata.nextRetryAt;
    if (
      typeof nextRetryAt === "string" &&
      nextRetryAt.length > 0 &&
      new Date(nextRetryAt).getTime() > now.getTime()
    ) {
      continue;
    }

    try {
      const verified = await verifyTransfer(payout.externalRef);
      if (isSuccessStatus(verified.status)) {
        await settleEscrowFromTransferWebhook(payout.externalRef);
        await db.transaction.update({
          where: { id: payout.id },
          data: {
            metadata: {
              ...metadata,
              orchestrationStatus: "COMPLETED",
              nextRetryAt: null,
            },
          },
        });
        completed += 1;
        continue;
      }

      if (isFailedStatus(verified.status)) {
        const attempt = asNumber(metadata.attempts, 0) + 1;
        if (attempt >= maxRetries) {
          await db.transaction.update({
            where: { id: payout.id },
            data: {
              metadata: {
                ...metadata,
                attempts: attempt,
                orchestrationStatus: "DEAD_LETTER",
                deadLetteredAt: now.toISOString(),
                deadLetterReason: verified.status,
              },
            },
          });
          deadLettered += 1;
          await sendOpsAlert({
            event: "payout.dead_lettered",
            severity: "critical",
            message: "Payout entered dead-letter queue.",
            context: {
              transactionId: payout.id,
              externalRef: payout.externalRef,
              attempts: attempt,
              reason: verified.status,
            },
          });
        } else {
          await db.transaction.update({
            where: { id: payout.id },
            data: {
              metadata: {
                ...metadata,
                attempts: attempt,
                orchestrationStatus: "RETRY",
                lastRetryReason: verified.status,
                nextRetryAt: nextRetryAtIso(attempt, now),
              },
            },
          });
          retried += 1;
        }
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : "unknown";
      errors.push(`payout:${payout.id}:${message}`);
      logger.error("Payout queue processing failed", {
        transactionId: payout.id,
        error: message,
      });
    }
  }

  return {
    checked,
    completed,
    retried,
    deadLettered,
    errors,
  };
}

export async function replayDeadLetteredPayout(transactionId: string, actorId: string) {
  const payout = await db.transaction.findUnique({
    where: { id: transactionId },
    select: {
      id: true,
      type: true,
      status: true,
      metadata: true,
    },
  });

  if (!payout || payout.type !== "PAYOUT") {
    throw new Error("Payout transaction not found.");
  }

  const metadata = toMetadataObject(payout.metadata);
  if (getStatus(metadata) !== "DEAD_LETTER") {
    throw new Error("Payout is not in dead-letter status.");
  }

  return db.transaction.update({
    where: { id: payout.id },
    data: {
      status: "PENDING",
      metadata: {
        ...metadata,
        orchestrationStatus: "RETRY",
        replayedById: actorId,
        replayedAt: new Date().toISOString(),
        nextRetryAt: new Date().toISOString(),
      },
    },
  });
}
