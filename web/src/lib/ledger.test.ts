import { beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "./db";
import {
  computeEscrowLedgerBalanceKobo,
  postEscrowLedgerJournal,
} from "./ledger";

vi.mock("./db", () => ({
  db: {
    adminAuditLog: {
      findFirst: vi.fn(),
      create: vi.fn(),
      findMany: vi.fn(),
    },
  },
}));

describe("escrow ledger", () => {
  const mockedDb = vi.mocked(db, true);

  beforeEach(() => {
    vi.clearAllMocks();
    mockedDb.adminAuditLog.findFirst.mockResolvedValue(null as never);
    mockedDb.adminAuditLog.create.mockResolvedValue({ id: "log_1" } as never);
  });

  it("posts a balanced funding journal entry", async () => {
    const result = await postEscrowLedgerJournal({
      escrowId: "esc_1",
      eventType: "FUNDING_CONFIRMED",
      idempotencyKey: "txn_1",
      amountKobo: BigInt(100000),
      feeKobo: BigInt(1000),
      actorId: "usr_1",
    });

    expect(result.posted).toBe(true);
    expect(mockedDb.adminAuditLog.create).toHaveBeenCalled();
  });

  it("records buyer-paid fee at funding and keeps escrow liability at principal", async () => {
    await postEscrowLedgerJournal({
      escrowId: "esc_2",
      eventType: "FUNDING_CONFIRMED",
      idempotencyKey: "txn_2",
      amountKobo: BigInt(100000),
      feeKobo: BigInt(2500),
      feePayer: "BUYER",
      fundingAmountKobo: BigInt(102500),
      actorId: "usr_1",
    });

    const payload = mockedDb.adminAuditLog.create.mock.calls.at(-1)?.[0] as
      | { data?: { metadata?: { lines?: Array<{ account: string; debitKobo: string; creditKobo: string }> } } }
      | undefined;
    const lines = payload?.data?.metadata?.lines ?? [];

    expect(lines).toEqual([
      { account: "PLATFORM_CASH", debitKobo: "102500", creditKobo: "0" },
      { account: "ESCROW_LIABILITY:esc_2", debitKobo: "0", creditKobo: "100000" },
      { account: "PLATFORM_FEE_REVENUE", debitKobo: "0", creditKobo: "2500" },
    ]);
  });

  it("keeps fee revenue on principal-only refund for buyer-paid fee model", async () => {
    await postEscrowLedgerJournal({
      escrowId: "esc_3",
      eventType: "REFUND_COMPLETED",
      idempotencyKey: "txn_3",
      amountKobo: BigInt(100000),
      feeKobo: BigInt(2500),
      feePayer: "BUYER",
      refundAmountKobo: BigInt(100000),
      refundedFeeKobo: BigInt(0),
      actorId: "usr_1",
    });

    const payload = mockedDb.adminAuditLog.create.mock.calls.at(-1)?.[0] as
      | { data?: { metadata?: { lines?: Array<{ account: string; debitKobo: string; creditKobo: string }> } } }
      | undefined;
    const lines = payload?.data?.metadata?.lines ?? [];

    expect(lines).toEqual([
      { account: "ESCROW_LIABILITY:esc_3", debitKobo: "100000", creditKobo: "0" },
      { account: "PLATFORM_CASH", debitKobo: "0", creditKobo: "100000" },
    ]);
  });

  it("reverses fee revenue on full refund for seller-fault buyer-paid disputes", async () => {
    await postEscrowLedgerJournal({
      escrowId: "esc_4",
      eventType: "REFUND_COMPLETED",
      idempotencyKey: "txn_4",
      amountKobo: BigInt(100000),
      feeKobo: BigInt(2500),
      feePayer: "BUYER",
      refundAmountKobo: BigInt(102500),
      refundedFeeKobo: BigInt(2500),
      actorId: "usr_1",
    });

    const payload = mockedDb.adminAuditLog.create.mock.calls.at(-1)?.[0] as
      | { data?: { metadata?: { lines?: Array<{ account: string; debitKobo: string; creditKobo: string }> } } }
      | undefined;
    const lines = payload?.data?.metadata?.lines ?? [];

    expect(lines).toEqual([
      { account: "ESCROW_LIABILITY:esc_4", debitKobo: "100000", creditKobo: "0" },
      { account: "PLATFORM_FEE_REVENUE", debitKobo: "2500", creditKobo: "0" },
      { account: "PLATFORM_CASH", debitKobo: "0", creditKobo: "102500" },
    ]);
  });

  it("calculates remaining liability balance for escrow", async () => {
    mockedDb.adminAuditLog.findMany.mockResolvedValue([
      {
        metadata: {
          escrowId: "esc_1",
          lines: [
            { account: "ESCROW_LIABILITY:esc_1", debitKobo: "0", creditKobo: "100000" },
          ],
        },
      },
      {
        metadata: {
          escrowId: "esc_1",
          lines: [
            { account: "ESCROW_LIABILITY:esc_1", debitKobo: "100000", creditKobo: "0" },
          ],
        },
      },
    ] as never);

    const balance = await computeEscrowLedgerBalanceKobo("esc_1");
    expect(balance).toBe(BigInt(0));
  });
});
