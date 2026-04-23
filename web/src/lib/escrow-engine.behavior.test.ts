import { beforeEach, describe, expect, it, vi } from "vitest";
import { DisputeReason, EscrowStatus } from "@prisma/client";
import { db } from "./db";
import {
  markEscrowFunded,
  openDisputeAtomically,
  transitionEscrow,
} from "./escrow-engine";
import { notifyEscrowFunded, notifyEscrowStatusChanged } from "./notifications";

vi.mock("./db", () => ({
  db: {
    $transaction: vi.fn(),
  },
}));

vi.mock("./notifications", () => ({
  notifyUsers: vi.fn(),
  notifyEscrowCreated: vi.fn(),
  notifyEscrowFunded: vi.fn(),
  notifyEscrowStatusChanged: vi.fn(),
}));

vi.mock("./payments", () => ({
  createTransferRecipient: vi.fn(),
  initiateRefund: vi.fn(),
  initiateTransfer: vi.fn(),
}));

describe("escrow-engine transactional behavior", () => {
  const mockedDb = vi.mocked(db, true);
  const mockedNotifyEscrowStatusChanged = vi.mocked(notifyEscrowStatusChanged);
  const mockedNotifyEscrowFunded = vi.mocked(notifyEscrowFunded);

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("prevents transition when concurrent status change is detected", async () => {
    const tx = {
      escrow: {
        findUnique: vi
          .fn()
          .mockResolvedValueOnce({
            id: "esc_1",
            title: "Phone sale",
            buyerId: "buyer_1",
            sellerId: "seller_1",
            status: EscrowStatus.FUNDED,
          })
          .mockResolvedValueOnce(null),
        updateMany: vi.fn().mockResolvedValue({ count: 0 }),
      },
      escrowStatusHistory: {
        create: vi.fn(),
      },
    };
    mockedDb.$transaction.mockImplementation(async (cb) => cb(tx as never));

    await expect(
      transitionEscrow("esc_1", EscrowStatus.DELIVERED, "seller_1")
    ).rejects.toThrow("Escrow state changed during transition. Retry the action.");

    expect(tx.escrow.updateMany).toHaveBeenCalledWith({
      where: { id: "esc_1", status: EscrowStatus.FUNDED },
      data: expect.objectContaining({ status: EscrowStatus.DELIVERED }),
    });
    expect(mockedNotifyEscrowStatusChanged).not.toHaveBeenCalled();
  });

  it("creates dispute and status transition atomically", async () => {
    const tx = {
      escrow: {
        findUnique: vi.fn().mockResolvedValue({
          id: "esc_1",
          title: "Laptop sale",
          amount: BigInt(150000),
          status: EscrowStatus.FUNDED,
          buyerId: "buyer_1",
          sellerId: "seller_1",
        }),
        updateMany: vi.fn().mockResolvedValue({ count: 1 }),
      },
      user: {
        findMany: vi.fn().mockResolvedValue([
          { id: "admin_1", role: "ADMIN" },
        ]),
        findUnique: vi
          .fn()
          .mockResolvedValueOnce({
            id: "buyer_1",
            createdAt: new Date("2025-01-01T00:00:00.000Z"),
            kycStatus: "VERIFIED",
          })
          .mockResolvedValueOnce({
            id: "seller_1",
            kycStatus: "VERIFIED",
          }),
      },
      dispute: {
        findFirst: vi.fn().mockResolvedValue(null),
        count: vi.fn().mockResolvedValue(0),
        groupBy: vi.fn().mockResolvedValue([]),
        create: vi.fn().mockResolvedValue({ id: "dsp_1" }),
      },
      disputeMessage: {
        create: vi.fn().mockResolvedValue({ id: "msg_1" }),
      },
      disputeEvent: {
        create: vi.fn().mockResolvedValue({ id: "evt_1" }),
      },
      disputeParticipantState: {
        createMany: vi.fn().mockResolvedValue({ count: 2 }),
      },
      escrowStatusHistory: {
        create: vi.fn().mockResolvedValue({ id: "hist_1" }),
      },
    };
    mockedDb.$transaction.mockImplementation(async (cb) => cb(tx as never));

    const dispute = await openDisputeAtomically({
      escrowId: "esc_1",
      openedById: "buyer_1",
      reason: DisputeReason.NON_DELIVERY,
      description: "Item was not delivered.",
    });

    expect(dispute.id).toBe("dsp_1");
    expect(tx.escrow.updateMany).toHaveBeenCalledWith({
      where: { id: "esc_1", status: EscrowStatus.FUNDED },
      data: { status: EscrowStatus.DISPUTED },
    });
    expect(tx.escrowStatusHistory.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        escrowId: "esc_1",
        fromStatus: EscrowStatus.FUNDED,
        toStatus: EscrowStatus.DISPUTED,
      }),
    });
    expect(mockedNotifyEscrowStatusChanged).toHaveBeenCalledWith({
      escrowId: "esc_1",
      title: "Laptop sale",
      status: EscrowStatus.DISPUTED,
      buyerId: "buyer_1",
      sellerId: "seller_1",
    });
  });

  it("blocks duplicate active dispute creation", async () => {
    const tx = {
      escrow: {
        findUnique: vi.fn().mockResolvedValue({
          id: "esc_1",
          title: "Laptop sale",
          status: EscrowStatus.FUNDED,
          buyerId: "buyer_1",
          sellerId: "seller_1",
        }),
        updateMany: vi.fn(),
      },
      dispute: {
        findFirst: vi.fn().mockResolvedValue({ id: "dsp_existing" }),
        create: vi.fn(),
      },
      escrowStatusHistory: {
        create: vi.fn(),
      },
    };
    mockedDb.$transaction.mockImplementation(async (cb) => cb(tx as never));

    await expect(
      openDisputeAtomically({
        escrowId: "esc_1",
        openedById: "buyer_1",
        reason: DisputeReason.NON_DELIVERY,
        description: "Still waiting",
      })
    ).rejects.toThrow("There is already an open dispute on this escrow");

    expect(tx.escrow.updateMany).not.toHaveBeenCalled();
    expect(mockedNotifyEscrowStatusChanged).not.toHaveBeenCalled();
  });

  it("is idempotent for already-funded escrow", async () => {
    const tx = {
      escrow: {
        findUnique: vi.fn().mockResolvedValue({
          id: "esc_1",
          title: "Phone sale",
          status: EscrowStatus.FUNDED,
          buyerId: "buyer_1",
          sellerId: "seller_1",
          amount: BigInt(100000),
          fee: BigInt(2500),
          feePayer: "BUYER",
          currency: "NGN",
        }),
        updateMany: vi.fn(),
      },
      transaction: {
        findFirst: vi.fn(),
        create: vi.fn(),
      },
      escrowStatusHistory: {
        create: vi.fn(),
      },
    };
    mockedDb.$transaction.mockImplementation(async (cb) => cb(tx as never));

    const fundedEscrow = await markEscrowFunded("ESC-123", "PAY-123");

    expect(fundedEscrow.id).toBe("esc_1");
    expect(tx.escrow.updateMany).not.toHaveBeenCalled();
    expect(tx.transaction.create).not.toHaveBeenCalled();
    expect(tx.escrowStatusHistory.create).not.toHaveBeenCalled();
    expect(mockedNotifyEscrowFunded).not.toHaveBeenCalled();
  });

  it("creates funding transaction once on first successful funding", async () => {
    const tx = {
      escrow: {
        findUnique: vi
          .fn()
          .mockResolvedValueOnce({
            id: "esc_1",
            title: "Phone sale",
            status: EscrowStatus.AWAITING_PAYMENT,
            buyerId: "buyer_1",
            sellerId: "seller_1",
            amount: BigInt(100000),
            fee: BigInt(2500),
            feePayer: "BUYER",
            currency: "NGN",
          })
          .mockResolvedValueOnce({
            id: "esc_1",
            title: "Phone sale",
            status: EscrowStatus.FUNDED,
            buyerId: "buyer_1",
            sellerId: "seller_1",
            amount: BigInt(100000),
            fee: BigInt(2500),
            feePayer: "BUYER",
            currency: "NGN",
          }),
        updateMany: vi.fn().mockResolvedValue({ count: 1 }),
      },
      transaction: {
        findFirst: vi.fn().mockResolvedValue(null),
        create: vi.fn().mockResolvedValue({ id: "txn_1" }),
      },
      escrowStatusHistory: {
        create: vi.fn().mockResolvedValue({ id: "hist_1" }),
      },
    };
    mockedDb.$transaction.mockImplementation(async (cb) => cb(tx as never));

    const fundedEscrow = await markEscrowFunded("ESC-123", "PAY-123");

    expect(fundedEscrow.status).toBe(EscrowStatus.FUNDED);
    expect(tx.escrow.updateMany).toHaveBeenCalledWith({
      where: { id: "esc_1", status: EscrowStatus.AWAITING_PAYMENT },
      data: expect.objectContaining({ status: EscrowStatus.FUNDED }),
    });
    expect(tx.transaction.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          escrowId: "esc_1",
          userId: "buyer_1",
          type: "FUNDING",
          status: "COMPLETED",
          externalRef: "PAY-123",
        }),
      })
    );
    expect(mockedNotifyEscrowFunded).toHaveBeenCalledTimes(1);
  });
});
