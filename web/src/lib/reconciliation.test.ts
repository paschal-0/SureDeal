import { beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "./db";
import {
  markEscrowFunded,
  markPayoutFailed,
  markRefundCompleted,
  markRefundFailed,
  settleEscrowFromTransferWebhook,
} from "./escrow-engine";
import { computeEscrowLedgerBalanceKobo } from "./ledger";
import { sendOpsAlert } from "./ops-alert";
import { verifyPayment, verifyRefund, verifyTransfer } from "./payments";
import { processPayoutOrchestrationQueue } from "./payout-orchestration";
import { runFinancialReconciliation } from "./reconciliation";

vi.mock("./db", () => ({
  db: {
    escrow: {
      findMany: vi.fn(),
    },
    transaction: {
      findMany: vi.fn(),
    },
    adminAuditLog: {
      create: vi.fn(),
    },
  },
}));

vi.mock("./escrow-engine", () => ({
  markEscrowFunded: vi.fn(),
  settleEscrowFromTransferWebhook: vi.fn(),
  markPayoutFailed: vi.fn(),
  markRefundCompleted: vi.fn(),
  markRefundFailed: vi.fn(),
}));

vi.mock("./payments", () => ({
  verifyPayment: vi.fn(),
  verifyTransfer: vi.fn(),
  verifyRefund: vi.fn(),
}));

vi.mock("./ledger", () => ({
  computeEscrowLedgerBalanceKobo: vi.fn(async () => BigInt(0)),
}));

vi.mock("./payout-orchestration", () => ({
  processPayoutOrchestrationQueue: vi.fn(async () => ({
    checked: 0,
    completed: 0,
    retried: 0,
    deadLettered: 0,
    errors: [],
  })),
}));

vi.mock("./ops-alert", () => ({
  sendOpsAlert: vi.fn(async () => undefined),
}));

vi.mock("./reconciliation-review", () => ({
  syncReconciliationReviewItems: vi.fn(async () => undefined),
}));

vi.mock("./logger", () => ({
  logger: {
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    debug: vi.fn(),
  },
}));

describe("runFinancialReconciliation", () => {
  const mockedDb = vi.mocked(db, true);
  const mockedVerifyPayment = vi.mocked(verifyPayment);
  const mockedVerifyTransfer = vi.mocked(verifyTransfer);
  const mockedVerifyRefund = vi.mocked(verifyRefund);
  const mockedComputeEscrowLedgerBalanceKobo = vi.mocked(computeEscrowLedgerBalanceKobo);
  const mockedProcessPayoutOrchestrationQueue = vi.mocked(processPayoutOrchestrationQueue);
  const mockedSendOpsAlert = vi.mocked(sendOpsAlert);
  const mockedMarkEscrowFunded = vi.mocked(markEscrowFunded);
  const mockedSettleEscrowFromTransferWebhook = vi.mocked(settleEscrowFromTransferWebhook);
  const mockedMarkPayoutFailed = vi.mocked(markPayoutFailed);
  const mockedMarkRefundCompleted = vi.mocked(markRefundCompleted);
  const mockedMarkRefundFailed = vi.mocked(markRefundFailed);

  beforeEach(() => {
    vi.clearAllMocks();
    mockedComputeEscrowLedgerBalanceKobo.mockResolvedValue(BigInt(0));
    mockedProcessPayoutOrchestrationQueue.mockResolvedValue({
      checked: 0,
      completed: 0,
      retried: 0,
      deadLettered: 0,
      errors: [],
    });
    mockedSendOpsAlert.mockResolvedValue(undefined);
  });

  it("reconciles funding, payout and refund records", async () => {
    mockedDb.escrow.findMany.mockResolvedValue([
      { id: "esc_1", paymentReference: "PAY-1" },
      { id: "esc_ledger_1" },
    ] as never);

    mockedDb.transaction.findMany
      .mockResolvedValueOnce([
        { id: "txn_pay_1", externalRef: "TRF-1" },
        { id: "txn_pay_2", externalRef: "TRF-2" },
      ] as never)
      .mockResolvedValueOnce([
        { id: "txn_ref_1", externalRef: "RFD-1" },
        { id: "txn_ref_2", externalRef: "RFD-2" },
      ] as never)
      .mockResolvedValueOnce([
        { type: "FUNDING", amount: BigInt(100000) },
        { type: "PAYOUT", amount: BigInt(60000) },
        { type: "REFUND", amount: BigInt(10000) },
      ] as never);

    mockedVerifyPayment.mockResolvedValue({
      reference: "PAY-1",
      status: "success",
      verified: true,
      amount: 100000,
      currency: "NGN",
      channel: "card",
      paidAt: "2026-01-01T00:00:00.000Z",
      customerEmail: "buyer@example.com",
      metadata: {},
    });
    mockedVerifyTransfer
      .mockResolvedValueOnce({ reference: "TRF-1", status: "success" })
      .mockResolvedValueOnce({ reference: "TRF-2", status: "failed" });
    mockedVerifyRefund
      .mockResolvedValueOnce({ reference: "RFD-1", status: "processed" })
      .mockResolvedValueOnce({ reference: "RFD-2", status: "failed" });

    const summary = await runFinancialReconciliation({ limit: 10 });

    expect(mockedMarkEscrowFunded).toHaveBeenCalledWith("PAY-1", "PAY-1", {
      paidAmountKobo: BigInt(100000),
    });
    expect(mockedSettleEscrowFromTransferWebhook).toHaveBeenCalledWith("TRF-1");
    expect(mockedMarkPayoutFailed).toHaveBeenCalledWith("TRF-2", "failed");
    expect(mockedMarkRefundCompleted).toHaveBeenCalledWith(
      "RFD-1",
      "Refund confirmed by reconciliation"
    );
    expect(mockedMarkRefundFailed).toHaveBeenCalledWith("RFD-2", "failed");
    expect(summary).toEqual({
      funding: { checked: 1, confirmed: 1 },
      payouts: { checked: 2, settled: 1, failed: 1 },
      refunds: { checked: 2, completed: 1, failed: 1 },
      queue: { checked: 0, completed: 0, retried: 0, deadLettered: 0 },
      ledger: {
        escrowsChecked: 2,
        escrowLiabilityTotalKobo: "0",
      },
      controls: {
        providerAvailableBalanceKobo: null,
        bankAvailableBalanceKobo: null,
        platformExpectedBalanceKobo: "30000",
        varianceKobo: null,
        bankVarianceKobo: null,
        payoutFreezeActivated: false,
      },
      errors: [],
    });
  });

  it("collects errors when provider verification fails", async () => {
    mockedDb.escrow.findMany.mockResolvedValue([
      { id: "esc_1", paymentReference: "PAY-1" },
      { id: "esc_ledger_1" },
    ] as never);
    mockedDb.transaction.findMany
      .mockResolvedValueOnce([{ id: "txn_pay_1", externalRef: "TRF-1" }] as never)
      .mockResolvedValueOnce([{ id: "txn_ref_1", externalRef: "RFD-1" }] as never)
      .mockResolvedValueOnce([] as never);

    mockedVerifyPayment.mockRejectedValue(new Error("payment verify failed"));
    mockedVerifyTransfer.mockRejectedValue(new Error("transfer verify failed"));
    mockedVerifyRefund.mockRejectedValue(new Error("refund verify failed"));

    const summary = await runFinancialReconciliation();

    expect(summary.funding.checked).toBe(1);
    expect(summary.payouts.checked).toBe(1);
    expect(summary.refunds.checked).toBe(1);
    expect(summary.errors).toEqual([
      "funding:esc_1:payment verify failed",
      "payout:txn_pay_1:transfer verify failed",
      "refund:txn_ref_1:refund verify failed",
    ]);
    expect(summary.controls.platformExpectedBalanceKobo).toBe("0");
  });

  it("skips records missing references", async () => {
    mockedDb.escrow.findMany.mockResolvedValue([
      { id: "esc_1", paymentReference: null },
      { id: "esc_ledger_1" },
    ] as never);
    mockedDb.transaction.findMany
      .mockResolvedValueOnce([{ id: "txn_pay_1", externalRef: null }] as never)
      .mockResolvedValueOnce([{ id: "txn_ref_1", externalRef: null }] as never)
      .mockResolvedValueOnce([] as never);

    const summary = await runFinancialReconciliation({ limit: 5 });

    expect(mockedVerifyPayment).not.toHaveBeenCalled();
    expect(mockedVerifyTransfer).not.toHaveBeenCalled();
    expect(mockedVerifyRefund).not.toHaveBeenCalled();
    expect(summary).toEqual({
      funding: { checked: 0, confirmed: 0 },
      payouts: { checked: 0, settled: 0, failed: 0 },
      refunds: { checked: 0, completed: 0, failed: 0 },
      queue: { checked: 0, completed: 0, retried: 0, deadLettered: 0 },
      ledger: {
        escrowsChecked: 2,
        escrowLiabilityTotalKobo: "0",
      },
      controls: {
        providerAvailableBalanceKobo: null,
        bankAvailableBalanceKobo: null,
        platformExpectedBalanceKobo: "0",
        varianceKobo: null,
        bankVarianceKobo: null,
        payoutFreezeActivated: false,
      },
      errors: [],
    });
  });

  it("activates payout freeze when provider variance exceeds threshold", async () => {
    mockedDb.escrow.findMany.mockResolvedValueOnce([] as never).mockResolvedValueOnce([] as never);
    mockedDb.transaction.findMany
      .mockResolvedValueOnce([] as never)
      .mockResolvedValueOnce([] as never)
      .mockResolvedValueOnce([{ type: "FUNDING", amount: BigInt(100000) }] as never);

    const summary = await runFinancialReconciliation({
      providerAvailableBalanceKobo: "50000",
      freezeThresholdKobo: "1000",
    });

    expect(summary.controls.payoutFreezeActivated).toBe(true);
    expect(mockedDb.adminAuditLog.create).toHaveBeenCalled();
    expect(mockedSendOpsAlert).toHaveBeenCalled();
  });
});
