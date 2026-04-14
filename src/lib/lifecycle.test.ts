import { beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "./db";
import { initiateEscrowPayout, transitionEscrow } from "./escrow-engine";
import { runEscrowLifecycleAutomation } from "./lifecycle";
import { notifyUsers } from "./notifications";
import { processPayoutOrchestrationQueue } from "./payout-orchestration";
import { processPendingVisionAnalyses } from "./vision";

vi.mock("./db", () => ({
  db: {
    $transaction: vi.fn(),
    escrow: {
      findMany: vi.fn(),
    },
    dispute: {
      findMany: vi.fn(),
      update: vi.fn(),
    },
    disputeEvent: {
      create: vi.fn(),
    },
  },
}));

vi.mock("./escrow-engine", () => ({
  transitionEscrow: vi.fn(),
  initiateEscrowPayout: vi.fn(),
}));

vi.mock("./notifications", () => ({
  notifyUsers: vi.fn(),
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

vi.mock("./vision", () => ({
  processPendingVisionAnalyses: vi.fn(async () => ({
    checked: 0,
    completed: 0,
    failed: 0,
    touchedDisputes: 0,
  })),
}));

describe("runEscrowLifecycleAutomation", () => {
  const mockedDb = vi.mocked(db, true);
  const mockedTransitionEscrow = vi.mocked(transitionEscrow);
  const mockedInitiateEscrowPayout = vi.mocked(initiateEscrowPayout);
  const mockedNotifyUsers = vi.mocked(notifyUsers);
  const mockedProcessPayoutOrchestrationQueue = vi.mocked(processPayoutOrchestrationQueue);
  const mockedProcessPendingVisionAnalyses = vi.mocked(processPendingVisionAnalyses);

  beforeEach(() => {
    vi.clearAllMocks();
    mockedDb.$transaction.mockImplementation(async (callback: (tx: unknown) => Promise<unknown>) => {
      const tx = {
        dispute: {
          update: mockedDb.dispute.update,
        },
        disputeEvent: {
          create: mockedDb.disputeEvent.create,
        },
      };
      return callback(tx as never);
    });
    mockedProcessPayoutOrchestrationQueue.mockResolvedValue({
      checked: 0,
      completed: 0,
      retried: 0,
      deadLettered: 0,
      errors: [],
    });
    mockedProcessPendingVisionAnalyses.mockResolvedValue({
      checked: 0,
      completed: 0,
      failed: 0,
      touchedDisputes: 0,
    });
  });

  it("expires unpaid escrows whose payment window has elapsed", async () => {
    mockedDb.escrow.findMany
      .mockResolvedValueOnce([{ id: "esc_1", buyerId: "buyer_1" }] as never)
      .mockResolvedValueOnce([] as never);
    mockedDb.dispute.findMany
      .mockResolvedValueOnce([] as never)
      .mockResolvedValueOnce([] as never)
      .mockResolvedValueOnce([] as never);

    const result = await runEscrowLifecycleAutomation({
      now: new Date("2026-01-01T00:00:00.000Z"),
    });

    expect(mockedTransitionEscrow).toHaveBeenCalledWith(
      "esc_1",
      "EXPIRED",
      "buyer_1",
      "Auto-expired: payment window elapsed"
    );
    expect(result.expired.transitioned).toBe(1);
  });

  it("auto-completes delivered escrows and attempts payout when due", async () => {
    mockedDb.escrow.findMany
      .mockResolvedValueOnce([] as never)
      .mockResolvedValueOnce(
        [
          {
            id: "esc_due",
            buyerId: "buyer_1",
            deliveredAt: new Date("2025-12-20T00:00:00.000Z"),
            inspectionPeriod: 3,
          },
        ] as never
      );
    mockedDb.dispute.findMany
      .mockResolvedValueOnce([] as never)
      .mockResolvedValueOnce([] as never)
      .mockResolvedValueOnce([] as never);

    mockedInitiateEscrowPayout.mockResolvedValue({ initiated: true } as never);

    const result = await runEscrowLifecycleAutomation({
      now: new Date("2026-01-01T00:00:00.000Z"),
    });

    expect(mockedTransitionEscrow).toHaveBeenCalledWith(
      "esc_due",
      "COMPLETED",
      "buyer_1",
      "Auto-release: inspection period elapsed"
    );
    expect(mockedInitiateEscrowPayout).toHaveBeenCalledWith(
      "esc_due",
      expect.objectContaining({
        initiatedById: "buyer_1",
        source: "system.lifecycle.auto_release",
      })
    );
    expect(result.autoReleased.transitionedToCompleted).toBe(1);
    expect(result.autoReleased.payoutInitiated).toBe(1);
  });

  it("auto-escalates stale disputes and notifies both parties", async () => {
    mockedDb.escrow.findMany
      .mockResolvedValueOnce([] as never)
      .mockResolvedValueOnce([] as never);
    mockedDb.dispute.findMany.mockResolvedValueOnce(
      [
        {
          id: "dsp_1",
          escrowId: "esc_1",
          status: "OPEN",
          escrow: {
            id: "esc_1",
            title: "Phone sale",
            buyerId: "buyer_1",
            sellerId: "seller_1",
          },
        },
      ] as never
    );
    mockedDb.dispute.findMany.mockResolvedValueOnce([] as never);
    mockedDb.dispute.findMany.mockResolvedValueOnce([] as never);
    mockedDb.dispute.update.mockResolvedValue({ id: "dsp_1" } as never);

    const result = await runEscrowLifecycleAutomation({
      now: new Date("2026-01-10T00:00:00.000Z"),
      disputeEscalationDays: 3,
    });

    expect(mockedDb.dispute.update).toHaveBeenCalledWith({
      where: { id: "dsp_1" },
      data: expect.objectContaining({
        status: "ESCALATED",
        adminNotes: "Auto-escalated after 3 days without resolution.",
      }),
    });
    expect(mockedNotifyUsers).toHaveBeenCalledTimes(1);
    expect(result.disputes.checked).toBe(0);
    expect(result.disputes.escalated).toBe(1);
    expect(result.disputes.remindersSent).toBe(0);
  });
});
