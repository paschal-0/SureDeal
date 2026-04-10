import { beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "./db";
import { settleEscrowFromTransferWebhook } from "./escrow-engine";
import { sendOpsAlert } from "./ops-alert";
import { verifyTransfer } from "./payments";
import {
  processPayoutOrchestrationQueue,
  replayDeadLetteredPayout,
} from "./payout-orchestration";

vi.mock("./db", () => ({
  db: {
    transaction: {
      findMany: vi.fn(),
      findUnique: vi.fn(),
      update: vi.fn(),
    },
  },
}));

vi.mock("./payments", () => ({
  verifyTransfer: vi.fn(),
  createTransferRecipient: vi.fn(),
  initiateTransfer: vi.fn(),
}));

vi.mock("./escrow-engine", () => ({
  settleEscrowFromTransferWebhook: vi.fn(),
}));

vi.mock("./ops-alert", () => ({
  sendOpsAlert: vi.fn(async () => undefined),
}));

describe("payout orchestration", () => {
  const mockedDb = vi.mocked(db, true);
  const mockedVerifyTransfer = vi.mocked(verifyTransfer);
  const mockedSettle = vi.mocked(settleEscrowFromTransferWebhook);
  const mockedSendOpsAlert = vi.mocked(sendOpsAlert);

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("processes pending payout to completion when provider confirms success", async () => {
    mockedDb.transaction.findMany.mockResolvedValueOnce([
      {
        id: "txn_1",
        type: "PAYOUT",
        status: "PENDING",
        externalRef: "TRF-1",
        metadata: { orchestrationStatus: "QUEUED" },
      },
    ] as never);
    mockedVerifyTransfer.mockResolvedValueOnce({
      reference: "TRF-1",
      status: "success",
    } as never);

    const summary = await processPayoutOrchestrationQueue({ limit: 5 });

    expect(summary.completed).toBe(1);
    expect(mockedSettle).toHaveBeenCalledWith("TRF-1");
  });

  it("moves payout to dead-letter after max retry threshold", async () => {
    process.env.PAYOUT_MAX_RETRY_ATTEMPTS = "1";
    mockedDb.transaction.findMany.mockResolvedValueOnce([
      {
        id: "txn_dead",
        type: "PAYOUT",
        status: "PENDING",
        externalRef: "TRF-2",
        metadata: { orchestrationStatus: "RETRY", attempts: 0 },
      },
    ] as never);
    mockedVerifyTransfer.mockResolvedValueOnce({
      reference: "TRF-2",
      status: "failed",
    } as never);

    const summary = await processPayoutOrchestrationQueue({ limit: 5 });

    expect(summary.deadLettered).toBe(1);
    expect(mockedSendOpsAlert).toHaveBeenCalled();
  });

  it("replays dead-lettered payout back into retry queue", async () => {
    mockedDb.transaction.findUnique.mockResolvedValueOnce({
      id: "txn_2",
      type: "PAYOUT",
      status: "FAILED",
      metadata: { orchestrationStatus: "DEAD_LETTER" },
    } as never);
    mockedDb.transaction.update.mockResolvedValueOnce({
      id: "txn_2",
      status: "PENDING",
    } as never);

    const updated = await replayDeadLetteredPayout("txn_2", "admin_1");

    expect(updated.status).toBe("PENDING");
    expect(mockedDb.transaction.update).toHaveBeenCalled();
  });
});
