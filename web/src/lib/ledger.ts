import type { EscrowFeePayer, Prisma } from "@prisma/client";
import { db } from "./db";
import {
  computeEscrowFundingAmountKobo,
  computeEscrowPayoutAmountKobo,
  computeEscrowRefundAmountKobo,
  resolveEscrowFeePayer,
} from "./escrow-pricing";

type LedgerAccount =
  | "PLATFORM_CASH"
  | "PLATFORM_FEE_REVENUE"
  | `ESCROW_LIABILITY:${string}`;

type LedgerEventType = "FUNDING_CONFIRMED" | "PAYOUT_COMPLETED" | "REFUND_COMPLETED";

interface LedgerLine {
  account: LedgerAccount;
  debitKobo: bigint;
  creditKobo: bigint;
}

interface LedgerPostParams {
  escrowId: string;
  eventType: LedgerEventType;
  idempotencyKey: string;
  amountKobo: bigint;
  feeKobo: bigint;
  feePayer?: EscrowFeePayer | null;
  fundingAmountKobo?: bigint;
  payoutAmountKobo?: bigint;
  refundAmountKobo?: bigint;
  refundedFeeKobo?: bigint;
  actorId?: string | null;
  tx?: Prisma.TransactionClient;
}

function asKoboString(value: bigint) {
  return value.toString();
}

function escrowLiabilityAccount(escrowId: string): LedgerAccount {
  return `ESCROW_LIABILITY:${escrowId}`;
}

function sum(lines: LedgerLine[], field: "debitKobo" | "creditKobo") {
  return lines.reduce((acc, line) => acc + line[field], BigInt(0));
}

function toJsonLines(lines: LedgerLine[]) {
  return lines.map((line) => ({
    account: line.account,
    debitKobo: asKoboString(line.debitKobo),
    creditKobo: asKoboString(line.creditKobo),
  }));
}

function createJournalLines(params: {
  escrowId: string;
  eventType: LedgerEventType;
  amountKobo: bigint;
  feeKobo: bigint;
  feePayer?: EscrowFeePayer | null;
  fundingAmountKobo?: bigint;
  payoutAmountKobo?: bigint;
  refundAmountKobo?: bigint;
  refundedFeeKobo?: bigint;
}) {
  const liability = escrowLiabilityAccount(params.escrowId);
  const feePayer = resolveEscrowFeePayer(params.feePayer);
  const fundingKobo =
    params.fundingAmountKobo ??
    computeEscrowFundingAmountKobo({
      amountKobo: params.amountKobo,
      feeKobo: params.feeKobo,
      feePayer,
    });
  const payoutKobo =
    params.payoutAmountKobo ??
    computeEscrowPayoutAmountKobo({
      amountKobo: params.amountKobo,
      feeKobo: params.feeKobo,
      feePayer,
    });
  const refundKobo =
    params.refundAmountKobo ??
    computeEscrowRefundAmountKobo({
      amountKobo: params.amountKobo,
      feeKobo: params.feeKobo,
      feePayer,
    });
  const derivedRefundedFeeKobo =
    feePayer === "BUYER"
      ? refundKobo > params.amountKobo
        ? refundKobo - params.amountKobo
        : BigInt(0)
      : BigInt(0);
  const rawRefundedFeeKobo =
    typeof params.refundedFeeKobo === "bigint"
      ? params.refundedFeeKobo
      : derivedRefundedFeeKobo;
  const refundedFeeKobo =
    rawRefundedFeeKobo < BigInt(0)
      ? BigInt(0)
      : rawRefundedFeeKobo > params.feeKobo
        ? params.feeKobo
        : rawRefundedFeeKobo;

  if (params.eventType === "FUNDING_CONFIRMED") {
    if (feePayer === "BUYER") {
      return [
        {
          account: "PLATFORM_CASH" as LedgerAccount,
          debitKobo: fundingKobo,
          creditKobo: BigInt(0),
        },
        {
          account: liability,
          debitKobo: BigInt(0),
          creditKobo: params.amountKobo,
        },
        {
          account: "PLATFORM_FEE_REVENUE" as LedgerAccount,
          debitKobo: BigInt(0),
          creditKobo: params.feeKobo,
        },
      ];
    }

    return [
      {
        account: "PLATFORM_CASH" as LedgerAccount,
        debitKobo: fundingKobo,
        creditKobo: BigInt(0),
      },
      {
        account: liability,
        debitKobo: BigInt(0),
        creditKobo: params.amountKobo,
      },
    ];
  }

  if (params.eventType === "PAYOUT_COMPLETED") {
    if (feePayer === "BUYER") {
      return [
        {
          account: liability,
          debitKobo: params.amountKobo,
          creditKobo: BigInt(0),
        },
        {
          account: "PLATFORM_CASH" as LedgerAccount,
          debitKobo: BigInt(0),
          creditKobo: payoutKobo,
        },
      ];
    }

    return [
      {
        account: liability,
        debitKobo: params.amountKobo,
        creditKobo: BigInt(0),
      },
      {
        account: "PLATFORM_CASH" as LedgerAccount,
        debitKobo: BigInt(0),
        creditKobo: payoutKobo,
      },
      {
        account: "PLATFORM_FEE_REVENUE" as LedgerAccount,
        debitKobo: BigInt(0),
        creditKobo: params.feeKobo,
      },
    ];
  }

  if (feePayer === "BUYER") {
    if (refundedFeeKobo > BigInt(0)) {
      return [
        {
          account: liability,
          debitKobo: params.amountKobo,
          creditKobo: BigInt(0),
        },
        {
          account: "PLATFORM_FEE_REVENUE" as LedgerAccount,
          debitKobo: refundedFeeKobo,
          creditKobo: BigInt(0),
        },
        {
          account: "PLATFORM_CASH" as LedgerAccount,
          debitKobo: BigInt(0),
          creditKobo: params.amountKobo + refundedFeeKobo,
        },
      ];
    }
    return [
      {
        account: liability,
        debitKobo: params.amountKobo,
        creditKobo: BigInt(0),
      },
      {
        account: "PLATFORM_CASH" as LedgerAccount,
        debitKobo: BigInt(0),
        creditKobo: params.amountKobo,
      },
    ];
  }

  return [
    {
      account: liability,
      debitKobo: params.amountKobo,
      creditKobo: BigInt(0),
    },
    {
      account: "PLATFORM_CASH" as LedgerAccount,
      debitKobo: BigInt(0),
      creditKobo: params.amountKobo,
    },
  ];
}

function getAuditClient(params: LedgerPostParams) {
  const client = params.tx as
    | (Prisma.TransactionClient & {
        adminAuditLog?: {
          findFirst: (...args: unknown[]) => Promise<unknown>;
          create: (...args: unknown[]) => Promise<unknown>;
        };
      })
    | undefined;

  if (client?.adminAuditLog) {
    return client.adminAuditLog;
  }

  if (db.adminAuditLog) {
    return db.adminAuditLog;
  }

  return null;
}

export async function postEscrowLedgerJournal(params: LedgerPostParams) {
  const lines = createJournalLines({
    escrowId: params.escrowId,
    eventType: params.eventType,
    amountKobo: params.amountKobo,
    feeKobo: params.feeKobo,
    feePayer: params.feePayer,
    fundingAmountKobo: params.fundingAmountKobo,
    payoutAmountKobo: params.payoutAmountKobo,
    refundAmountKobo: params.refundAmountKobo,
    refundedFeeKobo: params.refundedFeeKobo,
  });
  const debitTotal = sum(lines, "debitKobo");
  const creditTotal = sum(lines, "creditKobo");

  if (debitTotal !== creditTotal) {
    throw new Error("Ledger journal is unbalanced.");
  }

  const targetId = `escrow:${params.escrowId}:event:${params.eventType}:idempotency:${params.idempotencyKey}`;
  const audit = getAuditClient(params);
  if (!audit) {
    return { posted: false, duplicate: false, skipped: true };
  }
  const existing = await audit.findFirst({
    where: {
      action: "ledger.journal.posted",
      targetType: "escrow_journal",
      targetId,
    },
    select: { id: true },
  });

  if (existing) {
    return { posted: false, duplicate: true };
  }

  await audit.create({
    data: {
      actorId: params.actorId ?? null,
      action: "ledger.journal.posted",
      targetType: "escrow_journal",
      targetId,
      metadata: {
        escrowId: params.escrowId,
        eventType: params.eventType,
        idempotencyKey: params.idempotencyKey,
        debitTotalKobo: asKoboString(debitTotal),
        creditTotalKobo: asKoboString(creditTotal),
        lines: toJsonLines(lines),
      },
    },
  });

  return { posted: true, duplicate: false };
}

function parseBigInt(value: unknown) {
  if (typeof value === "bigint") return value;
  if (typeof value === "number" && Number.isFinite(value)) return BigInt(value);
  if (typeof value === "string" && value.length > 0) {
    try {
      return BigInt(value);
    } catch {
      return BigInt(0);
    }
  }
  return BigInt(0);
}

export async function computeEscrowLedgerBalanceKobo(escrowId: string) {
  const logs = await db.adminAuditLog.findMany({
    where: {
      action: "ledger.journal.posted",
      targetType: "escrow_journal",
      metadata: {
        path: ["escrowId"],
        equals: escrowId,
      },
    },
    select: { metadata: true },
  });

  const liabilityAccount = escrowLiabilityAccount(escrowId);
  let balance = BigInt(0);

  for (const log of logs) {
    if (!log.metadata || typeof log.metadata !== "object" || Array.isArray(log.metadata)) {
      continue;
    }
    const lines = (log.metadata as Record<string, unknown>).lines;
    if (!Array.isArray(lines)) continue;

    for (const line of lines) {
      if (!line || typeof line !== "object" || Array.isArray(line)) continue;
      const account = (line as Record<string, unknown>).account;
      if (account !== liabilityAccount) continue;
      const debit = parseBigInt((line as Record<string, unknown>).debitKobo);
      const credit = parseBigInt((line as Record<string, unknown>).creditKobo);
      balance += credit - debit;
    }
  }

  return balance;
}
