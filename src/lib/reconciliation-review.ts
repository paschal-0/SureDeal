import { Prisma, ReconciliationIssueStatus } from "@prisma/client";
import { db } from "@/lib/db";

export type ReconciliationReviewAction =
  | "ACKNOWLEDGE"
  | "HOLD_PAYOUTS"
  | "APPROVE_RELEASE"
  | "RESOLVE"
  | "ASSIGN";

type ReconciliationLikeSummary = {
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
    varianceKobo: string | null;
    bankVarianceKobo: string | null;
    payoutFreezeActivated: boolean;
    providerAvailableBalanceKobo: string | null;
    bankAvailableBalanceKobo: string | null;
    platformExpectedBalanceKobo: string;
  };
  errors: string[];
};

const TRACKED_FINGERPRINTS = [
  "provider_variance",
  "bank_variance",
  "queue_errors",
  "ledger_mismatch",
] as const;

function parseBigInt(value: string | null) {
  if (!value) return null;
  try {
    return BigInt(value);
  } catch {
    return null;
  }
}

function abs(value: bigint) {
  return value < BigInt(0) ? value * BigInt(-1) : value;
}

function varianceIssueThresholdKobo() {
  const parsed = Number.parseInt(process.env.RECON_REVIEW_VARIANCE_MIN_KOBO || "", 10);
  if (!Number.isFinite(parsed) || parsed < 1) return BigInt(1_000);
  return BigInt(parsed);
}

async function upsertReviewItem(params: {
  fingerprint: string;
  issueType: "PROVIDER_VARIANCE" | "BANK_VARIANCE" | "QUEUE_ERRORS" | "LEDGER_MISMATCH";
  title: string;
  detail: string;
  amountKobo?: bigint;
  holdRecommended: boolean;
  context: Record<string, unknown>;
}) {
  const existing = await db.reconciliationReviewItem.findUnique({
    where: { fingerprint: params.fingerprint },
    select: { id: true, status: true },
  });

  if (!existing) {
    return db.reconciliationReviewItem.create({
      data: {
        fingerprint: params.fingerprint,
        issueType: params.issueType,
        status: "OPEN",
        title: params.title,
        detail: params.detail,
        amountKobo: params.amountKobo,
        holdRecommended: params.holdRecommended,
        context: params.context as Prisma.InputJsonObject,
      },
    });
  }

  return db.reconciliationReviewItem.update({
    where: { id: existing.id },
    data: {
      issueType: params.issueType,
      title: params.title,
      detail: params.detail,
      amountKobo: params.amountKobo,
      holdRecommended: params.holdRecommended,
      context: params.context as Prisma.InputJsonObject,
      status:
        existing.status === "APPROVED" || existing.status === "RESOLVED"
          ? "OPEN"
          : existing.status,
      resolvedAt: null,
      resolvedBy: null,
    },
  });
}

async function resolveInactiveReviewItems(activeFingerprints: Set<string>) {
  const candidates = await db.reconciliationReviewItem.findMany({
    where: {
      status: { in: ["OPEN", "ACKNOWLEDGED", "HOLD", "APPROVED"] },
      fingerprint: { in: [...TRACKED_FINGERPRINTS] },
    },
    select: { id: true, fingerprint: true },
  });

  const toResolve = candidates
    .filter((item) => !activeFingerprints.has(item.fingerprint))
    .map((item) => item.id);

  if (toResolve.length === 0) return;

  await db.reconciliationReviewItem.updateMany({
    where: { id: { in: toResolve } },
    data: {
      status: "RESOLVED",
      resolvedAt: new Date(),
      resolvedBy: "system",
    },
  });
}

export async function syncReconciliationReviewItems(summary: ReconciliationLikeSummary) {
  const active = new Set<string>();
  const varianceThreshold = varianceIssueThresholdKobo();
  const providerVariance = parseBigInt(summary.controls.varianceKobo);
  const bankVariance = parseBigInt(summary.controls.bankVarianceKobo);

  if (providerVariance !== null && abs(providerVariance) >= varianceThreshold) {
    active.add("provider_variance");
    await upsertReviewItem({
      fingerprint: "provider_variance",
      issueType: "PROVIDER_VARIANCE",
      title: "Provider balance mismatch",
      detail: "Provider-reported available balance diverges from internal expected balance.",
      amountKobo: providerVariance,
      holdRecommended: true,
      context: {
        varianceKobo: providerVariance.toString(),
        expectedBalanceKobo: summary.controls.platformExpectedBalanceKobo,
        providerAvailableBalanceKobo: summary.controls.providerAvailableBalanceKobo,
      },
    });
  }

  if (bankVariance !== null && abs(bankVariance) >= varianceThreshold) {
    active.add("bank_variance");
    await upsertReviewItem({
      fingerprint: "bank_variance",
      issueType: "BANK_VARIANCE",
      title: "Bank ledger mismatch",
      detail: "Bank-reported settlement account balance diverges from internal expected balance.",
      amountKobo: bankVariance,
      holdRecommended: true,
      context: {
        varianceKobo: bankVariance.toString(),
        expectedBalanceKobo: summary.controls.platformExpectedBalanceKobo,
        bankAvailableBalanceKobo: summary.controls.bankAvailableBalanceKobo,
      },
    });
  }

  if (summary.queue.deadLettered > 0 || summary.errors.length > 0) {
    active.add("queue_errors");
    await upsertReviewItem({
      fingerprint: "queue_errors",
      issueType: "QUEUE_ERRORS",
      title: "Payout queue exceptions detected",
      detail: "Dead-lettered payouts or reconciliation errors require operator triage.",
      holdRecommended: summary.queue.deadLettered > 0,
      context: {
        queue: summary.queue,
        errorSample: summary.errors.slice(0, 5),
      },
    });
  }

  const liability = parseBigInt(summary.ledger.escrowLiabilityTotalKobo);
  if (liability !== null && liability < BigInt(0)) {
    active.add("ledger_mismatch");
    await upsertReviewItem({
      fingerprint: "ledger_mismatch",
      issueType: "LEDGER_MISMATCH",
      title: "Negative escrow liability detected",
      detail: "Escrow liability total is negative and requires ledger investigation.",
      amountKobo: liability,
      holdRecommended: true,
      context: {
        escrowLiabilityTotalKobo: summary.ledger.escrowLiabilityTotalKobo,
        escrowsChecked: summary.ledger.escrowsChecked,
      },
    });
  }

  await resolveInactiveReviewItems(active);
}

async function maybeAutoUnfreezeAfterApproval(excludeItemId: string) {
  const remainingHoldItems = await db.reconciliationReviewItem.count({
    where: {
      id: { not: excludeItemId },
      holdRecommended: true,
      status: { in: ["OPEN", "ACKNOWLEDGED", "HOLD"] },
    },
  });

  if (remainingHoldItems === 0) {
    await db.adminAuditLog.create({
      data: {
        action: "system.payout.unfreeze",
        targetType: "control",
        targetId: "payouts",
        metadata: {
          reason: "reconciliation_review_approved",
        },
      },
    });
  }
}

export async function applyReconciliationReviewAction(params: {
  itemId: string;
  actorId: string;
  action: ReconciliationReviewAction;
  note?: string;
  assigneeId?: string;
}) {
  const item = await db.reconciliationReviewItem.findUnique({
    where: { id: params.itemId },
    select: {
      id: true,
      status: true,
      title: true,
      fingerprint: true,
    },
  });

  if (!item) {
    throw new Error("Review item not found.");
  }

  const now = new Date();
  const note = params.note?.trim() || null;
  const actionLogMeta = {
    action: params.action,
    note,
    itemTitle: item.title,
    fingerprint: item.fingerprint,
  } as Record<string, unknown>;

  let data: Prisma.ReconciliationReviewItemUncheckedUpdateInput;
  if (params.action === "ACKNOWLEDGE") {
    data = {
      status: "ACKNOWLEDGED",
      acknowledgedAt: now,
      acknowledgedBy: params.actorId,
      context: {
        note,
      },
    };
  } else if (params.action === "HOLD_PAYOUTS") {
    data = {
      status: "HOLD",
      acknowledgedAt: now,
      acknowledgedBy: params.actorId,
      context: {
        note,
      },
    };

    await db.adminAuditLog.create({
      data: {
        actorId: params.actorId,
        action: "system.payout.freeze",
        targetType: "control",
        targetId: "payouts",
        metadata: {
          reason: "reconciliation_review_hold",
          reviewItemId: params.itemId,
          note,
        },
      },
    });
  } else if (params.action === "APPROVE_RELEASE") {
    data = {
      status: "APPROVED",
      approvedAt: now,
      approvedBy: params.actorId,
      context: {
        note,
      },
    };
    await maybeAutoUnfreezeAfterApproval(params.itemId);
  } else if (params.action === "ASSIGN") {
    if (!params.assigneeId) {
      throw new Error("Assignee is required.");
    }
    data = {
      assignedAdminId: params.assigneeId,
    };
  } else {
    data = {
      status: "RESOLVED",
      resolvedAt: now,
      resolvedBy: params.actorId,
      context: {
        note,
      },
    };
  }

  const updated = await db.reconciliationReviewItem.update({
    where: { id: params.itemId },
    data,
    include: {
      assignedAdmin: {
        select: { id: true, name: true, email: true },
      },
    },
  });

  await db.adminAuditLog.create({
    data: {
      actorId: params.actorId,
      action: "admin.reconciliation.review.action",
      targetType: "reconciliation_review_item",
      targetId: params.itemId,
      metadata: actionLogMeta as Prisma.InputJsonObject,
    },
  });

  return updated;
}

export async function listReconciliationReviewItems(params?: {
  status?: ReconciliationIssueStatus | "OPEN_QUEUE";
  limit?: number;
}) {
  const limit = Math.min(Math.max(params?.limit ?? 120, 1), 300);
  const where =
    params?.status === "OPEN_QUEUE"
      ? { status: { in: ["OPEN", "ACKNOWLEDGED", "HOLD"] as ReconciliationIssueStatus[] } }
      : params?.status
        ? { status: params.status }
        : {};

  return db.reconciliationReviewItem.findMany({
    where,
    include: {
      assignedAdmin: {
        select: { id: true, name: true, email: true },
      },
    },
    orderBy: [{ holdRecommended: "desc" }, { updatedAt: "desc" }],
    take: limit,
  });
}
