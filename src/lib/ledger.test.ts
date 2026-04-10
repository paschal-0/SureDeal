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
