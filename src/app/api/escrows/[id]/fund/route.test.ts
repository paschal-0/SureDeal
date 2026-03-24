import { beforeEach, describe, expect, it, vi } from "vitest";
import type { NextRequest } from "next/server";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { initializePayment } from "@/lib/payments";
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

function makeRequest(): NextRequest {
  return new Request("http://localhost/api/escrows/esc_1/fund", {
    method: "POST",
  }) as unknown as NextRequest;
}

describe("POST /api/escrows/[id]/fund", () => {
  const mockedAuth = vi.mocked(auth);
  const mockedDb = vi.mocked(db, true);
  const mockedInitializePayment = vi.mocked(initializePayment);

  beforeEach(() => {
    vi.clearAllMocks();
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
    expect(mockedInitializePayment).toHaveBeenCalled();
    expect(mockedDb.escrow.update).toHaveBeenCalledWith({
      where: { id: "esc_1" },
      data: { paymentUrl: "https://pay.example.com" },
    });
    expect(payload.paymentUrl).toBe("https://pay.example.com");
  });
});
