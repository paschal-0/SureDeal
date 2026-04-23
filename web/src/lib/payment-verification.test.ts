import { beforeEach, describe, expect, it, vi } from "vitest";
import { verifyEscrowFundingByReference } from "./payment-verification";
import { verifyPayment } from "./payments";
import { markEscrowFunded } from "./escrow-engine";
import { db } from "./db";

vi.mock("./payments", () => ({
  verifyPayment: vi.fn(),
}));

vi.mock("./escrow-engine", () => ({
  markEscrowFunded: vi.fn(),
}));

vi.mock("./db", () => ({
  db: {
    escrow: {
      findUnique: vi.fn(),
    },
  },
}));

describe("verifyEscrowFundingByReference", () => {
  const mockedVerifyPayment = vi.mocked(verifyPayment);
  const mockedMarkEscrowFunded = vi.mocked(markEscrowFunded);
  const mockedDb = vi.mocked(db, true);

  beforeEach(() => {
    vi.clearAllMocks();
    mockedDb.escrow.findUnique.mockResolvedValue({
      id: "esc_default",
      buyerId: "buyer_1",
      buyer: { email: "buyer@example.com" },
    } as never);
  });

  it("returns unverified result when provider status is not successful", async () => {
    mockedVerifyPayment.mockResolvedValue({
      reference: "ESC-REF-1",
      status: "failed",
      verified: false,
      amount: 100000,
      currency: "NGN",
      channel: "card",
      paidAt: new Date().toISOString(),
      customerEmail: "buyer@example.com",
      metadata: { escrow_id: "esc_1" },
    } as never);

    mockedDb.escrow.findUnique.mockResolvedValue({
      id: "esc_1",
      buyerId: "buyer_1",
      buyer: { email: "buyer@example.com" },
    } as never);

    const result = await verifyEscrowFundingByReference("ESC-REF-1");

    expect(result.verified).toBe(false);
    expect(result.applied).toBe(false);
    expect(result.escrowId).toBe("esc_1");
    expect(mockedMarkEscrowFunded).not.toHaveBeenCalled();
  });

  it("applies escrow funding transition when payment is verified", async () => {
    mockedVerifyPayment.mockResolvedValue({
      reference: "ESC-REF-2",
      status: "success",
      verified: true,
      amount: 200000,
      currency: "NGN",
      channel: "bank_transfer",
      paidAt: new Date().toISOString(),
      customerEmail: "buyer@example.com",
      metadata: { escrow_id: "esc_2" },
    } as never);
    mockedDb.escrow.findUnique.mockResolvedValue({
      id: "esc_2",
      buyerId: "buyer_1",
      buyer: { email: "buyer@example.com" },
    } as never);
    mockedMarkEscrowFunded.mockResolvedValue({
      id: "esc_2",
      status: "FUNDED",
    } as never);

    const result = await verifyEscrowFundingByReference("ESC-REF-2");

    expect(result.verified).toBe(true);
    expect(result.applied).toBe(true);
    expect(result.escrowId).toBe("esc_2");
    expect(mockedMarkEscrowFunded).toHaveBeenCalledWith("ESC-REF-2", "ESC-REF-2", {
      paidAmountKobo: BigInt(200000),
    });
  });

  it("supports escrowId metadata alias", async () => {
    mockedVerifyPayment.mockResolvedValue({
      reference: "ESC-REF-3",
      status: "abandoned",
      verified: false,
      amount: 50000,
      currency: "NGN",
      channel: "ussd",
      paidAt: new Date().toISOString(),
      customerEmail: "buyer@example.com",
      metadata: { escrowId: "esc_3" },
    } as never);

    mockedDb.escrow.findUnique.mockResolvedValue({
      id: "esc_3",
      buyerId: "buyer_1",
      buyer: { email: "buyer@example.com" },
    } as never);

    const result = await verifyEscrowFundingByReference("ESC-REF-3");
    expect(result.escrowId).toBe("esc_3");
  });

  it("rejects when actor is not escrow buyer", async () => {
    mockedVerifyPayment.mockResolvedValue({
      reference: "ESC-REF-4",
      status: "success",
      verified: true,
      amount: 100000,
      currency: "NGN",
      channel: "card",
      paidAt: new Date().toISOString(),
      customerEmail: "buyer@example.com",
      metadata: { escrow_id: "esc_4" },
    } as never);
    mockedDb.escrow.findUnique.mockResolvedValue({
      id: "esc_4",
      buyerId: "buyer_1",
      buyer: { email: "buyer@example.com" },
    } as never);

    await expect(
      verifyEscrowFundingByReference("ESC-REF-4", { actorUserId: "buyer_2" })
    ).rejects.toThrow("not authorized");
  });

  it("rejects when provider customer email mismatches escrow buyer email", async () => {
    mockedVerifyPayment.mockResolvedValue({
      reference: "ESC-REF-5",
      status: "success",
      verified: true,
      amount: 100000,
      currency: "NGN",
      channel: "card",
      paidAt: new Date().toISOString(),
      customerEmail: "other@example.com",
      metadata: { escrow_id: "esc_5" },
    } as never);
    mockedDb.escrow.findUnique.mockResolvedValue({
      id: "esc_5",
      buyerId: "buyer_1",
      buyer: { email: "buyer@example.com" },
    } as never);

    await expect(verifyEscrowFundingByReference("ESC-REF-5")).rejects.toThrow(
      "does not match escrow buyer"
    );
  });
});
