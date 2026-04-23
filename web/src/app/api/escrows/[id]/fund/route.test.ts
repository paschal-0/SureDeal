import { beforeEach, describe, expect, it, vi } from "vitest";
import type { NextRequest } from "next/server";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { initializePayment } from "@/lib/payments";
import { runRiskAssessment } from "@/lib/risk-engine";
import { POST } from "./route";

vi.mock("@/lib/auth", () => ({
  auth: vi.fn(),
}));

vi.mock("@/lib/payments", () => ({
  initializePayment: vi.fn(),
}));

vi.mock("@/lib/db", () => ({
  db: {
    escrow: {
      findUnique: vi.fn(),
      update: vi.fn(),
    },
  },
}));

vi.mock("@/lib/risk-engine", () => ({
  runRiskAssessment: vi.fn(),
  getRiskDecisionHttpStatus: vi.fn((action: string) =>
    action === "MANUAL_REVIEW_HOLD" ? 423 : 403
  ),
  buildRiskBlockedResponse: vi.fn((decision: { action: string }) => ({
    error: "Blocked by risk controls",
    code: `RISK_${decision.action}`,
  })),
}));

function makeRequest(): NextRequest {
  return new Request("http://localhost/api/escrows/esc_1/fund", {
    method: "POST",
  }) as unknown as NextRequest;
}

describe("POST /api/escrows/[id]/fund", () => {
  const mockedAuth = vi.mocked(auth);
  const mockedDb = vi.mocked(db, true);
  const mockedInitializePayment = vi.mocked(initializePayment);
  const mockedRunRiskAssessment = vi.mocked(runRiskAssessment);

  beforeEach(() => {
    vi.clearAllMocks();
    mockedRunRiskAssessment.mockResolvedValue({
      action: "ALLOW",
      event: "FUNDING_INIT",
      score: 0,
      summary: "allow",
      actorId: "buyer_1",
      subjectUserId: "buyer_1",
      ipAddress: "127.0.0.1",
      evaluatedAt: new Date().toISOString(),
      triggeredRules: [],
    } as never);
  });

  it("returns 401 when user is unauthenticated", async () => {
    mockedAuth.mockResolvedValue(null);

    const response = await POST(makeRequest(), {
      params: Promise.resolve({ id: "esc_1" }),
    });

    expect(response.status).toBe(401);
  });

  it("returns 404 when escrow does not exist", async () => {
    mockedAuth.mockResolvedValue({ user: { id: "buyer_1" } } as never);
    mockedDb.escrow.findUnique.mockResolvedValue(null);

    const response = await POST(makeRequest(), {
      params: Promise.resolve({ id: "esc_missing" }),
    });

    expect(response.status).toBe(404);
  });

  it("returns 403 when user is not escrow buyer", async () => {
    mockedAuth.mockResolvedValue({ user: { id: "buyer_1" } } as never);
    mockedDb.escrow.findUnique.mockResolvedValue({
      id: "esc_1",
      buyerId: "buyer_2",
      status: "AWAITING_PAYMENT",
      buyer: { email: "buyer@example.com" },
      amount: BigInt(100000),
      fee: BigInt(1000),
      feePayer: "BUYER",
      paymentReference: "ESC-REF",
    } as never);

    const response = await POST(makeRequest(), {
      params: Promise.resolve({ id: "esc_1" }),
    });

    expect(response.status).toBe(403);
  });

  it("returns 400 when escrow is not awaiting payment", async () => {
    mockedAuth.mockResolvedValue({ user: { id: "buyer_1" } } as never);
    mockedDb.escrow.findUnique.mockResolvedValue({
      id: "esc_1",
      buyerId: "buyer_1",
      status: "FUNDED",
      buyer: { email: "buyer@example.com" },
      amount: BigInt(100000),
      fee: BigInt(1000),
      feePayer: "BUYER",
      paymentReference: "ESC-REF",
    } as never);

    const response = await POST(makeRequest(), {
      params: Promise.resolve({ id: "esc_1" }),
    });

    expect(response.status).toBe(400);
  });

  it("initializes payment and stores payment URL", async () => {
    mockedAuth.mockResolvedValue({ user: { id: "buyer_1" } } as never);
    mockedDb.escrow.findUnique.mockResolvedValue({
      id: "esc_1",
      buyerId: "buyer_1",
      status: "AWAITING_PAYMENT",
      buyer: { email: "buyer@example.com" },
      amount: BigInt(100000),
      fee: BigInt(1000),
      feePayer: "BUYER",
      paymentReference: "ESC-REF",
    } as never);
    mockedInitializePayment.mockResolvedValue({
      authorizationUrl: "https://pay.example.com",
      accessCode: "AC_123",
      reference: "ESC-REF",
    });

    const response = await POST(makeRequest(), {
      params: Promise.resolve({ id: "esc_1" }),
    });
    const payload = await response.json();

    expect(response.status).toBe(200);
    expect(mockedInitializePayment).toHaveBeenCalledWith(
      expect.objectContaining({
        amount: 101000,
      })
    );
    expect(mockedDb.escrow.update).toHaveBeenCalledWith({
      where: { id: "esc_1" },
      data: { paymentUrl: "https://pay.example.com" },
    });
    expect(payload.paymentUrl).toBe("https://pay.example.com");
  });

  it("returns 400 when buyer email is invalid and no session fallback email exists", async () => {
    mockedAuth.mockResolvedValue({ user: { id: "buyer_1" } } as never);
    mockedDb.escrow.findUnique.mockResolvedValue({
      id: "esc_1",
      buyerId: "buyer_1",
      status: "AWAITING_PAYMENT",
      buyer: { email: "invalid-email" },
      amount: BigInt(100000),
      fee: BigInt(1000),
      feePayer: "BUYER",
      paymentReference: "ESC-REF",
    } as never);

    const response = await POST(makeRequest(), {
      params: Promise.resolve({ id: "esc_1" }),
    });
    const payload = await response.json();

    expect(response.status).toBe(400);
    expect(payload.error).toMatch(/email/i);
    expect(mockedInitializePayment).not.toHaveBeenCalled();
  });

  it("falls back to session email when escrow buyer email is invalid", async () => {
    mockedAuth.mockResolvedValue({
      user: { id: "buyer_1", email: "buyer-session@example.com" },
    } as never);
    mockedDb.escrow.findUnique.mockResolvedValue({
      id: "esc_1",
      buyerId: "buyer_1",
      status: "AWAITING_PAYMENT",
      buyer: { email: "invalid-email" },
      amount: BigInt(100000),
      fee: BigInt(1000),
      feePayer: "BUYER",
      paymentReference: "ESC-REF",
    } as never);
    mockedInitializePayment.mockResolvedValue({
      authorizationUrl: "https://pay.example.com",
      accessCode: "AC_123",
      reference: "ESC-REF",
    });

    const response = await POST(makeRequest(), {
      params: Promise.resolve({ id: "esc_1" }),
    });

    expect(response.status).toBe(200);
    expect(mockedInitializePayment).toHaveBeenCalledWith(
      expect.objectContaining({
        email: "buyer-session@example.com",
      })
    );
  });

  it("maps Paystack invalid email errors to 400 response", async () => {
    mockedAuth.mockResolvedValue({ user: { id: "buyer_1" } } as never);
    mockedDb.escrow.findUnique.mockResolvedValue({
      id: "esc_1",
      buyerId: "buyer_1",
      status: "AWAITING_PAYMENT",
      buyer: { email: "buyer@example.com" },
      amount: BigInt(100000),
      fee: BigInt(1000),
      feePayer: "BUYER",
      paymentReference: "ESC-REF",
    } as never);
    mockedInitializePayment.mockRejectedValueOnce(
      new Error(
        'Paystack API error: 400 — {"status":false,"code":"invalid_email_address"}'
      )
    );

    const response = await POST(makeRequest(), {
      params: Promise.resolve({ id: "esc_1" }),
    });
    const payload = await response.json();

    expect(response.status).toBe(400);
    expect(payload.error).toMatch(/email/i);
  });

  it("returns hold response when risk engine flags funding init", async () => {
    mockedAuth.mockResolvedValue({ user: { id: "buyer_1" } } as never);
    mockedDb.escrow.findUnique.mockResolvedValue({
      id: "esc_1",
      buyerId: "buyer_1",
      status: "AWAITING_PAYMENT",
      buyer: { email: "buyer@example.com" },
      amount: BigInt(100000),
      fee: BigInt(1000),
      feePayer: "BUYER",
      paymentReference: "ESC-REF",
    } as never);
    mockedRunRiskAssessment.mockResolvedValueOnce({
      action: "MANUAL_REVIEW_HOLD",
      event: "FUNDING_INIT",
      score: 72,
      summary: "manual hold",
      actorId: "buyer_1",
      subjectUserId: "buyer_1",
      ipAddress: "127.0.0.1",
      evaluatedAt: new Date().toISOString(),
      triggeredRules: [{ ruleId: "ip.rapid_change_1h", points: 18, reason: "ip churn" }],
    } as never);

    const response = await POST(makeRequest(), {
      params: Promise.resolve({ id: "esc_1" }),
    });
    const payload = await response.json();

    expect(response.status).toBe(423);
    expect(payload.code).toBe("RISK_MANUAL_REVIEW_HOLD");
    expect(mockedInitializePayment).not.toHaveBeenCalled();
  });
});
