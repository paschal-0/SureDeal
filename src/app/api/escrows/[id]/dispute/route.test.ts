import { beforeEach, describe, expect, it, vi } from "vitest";
import type { NextRequest } from "next/server";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { transitionEscrow } from "@/lib/escrow-engine";
import { POST } from "./route";

vi.mock("@/lib/auth", () => ({
  auth: vi.fn(),
}));

vi.mock("@/lib/escrow-engine", () => ({
  transitionEscrow: vi.fn(),
}));

vi.mock("@/lib/db", () => ({
  db: {
    escrow: {
      findUnique: vi.fn(),
    },
    dispute: {
      findFirst: vi.fn(),
    },
    $transaction: vi.fn(),
  },
}));

function makeRequest(body: Record<string, unknown>): NextRequest {
  return new Request("http://localhost/api/escrows/esc_1/dispute", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  }) as unknown as NextRequest;
}

describe("POST /api/escrows/[id]/dispute", () => {
  const mockedAuth = vi.mocked(auth);
  const mockedDb = vi.mocked(db, true);
  const mockedTransitionEscrow = vi.mocked(transitionEscrow);

  beforeEach(() => {
    vi.clearAllMocks();
    mockedDb.$transaction.mockImplementation(async (callback: never) =>
      callback({
        dispute: {
          create: vi.fn().mockResolvedValue({ id: "dsp_1" }),
        },
      })
    );
  });

  it("returns 401 when user is unauthenticated", async () => {
    mockedAuth.mockResolvedValue(null);

    const response = await POST(
      makeRequest({
        reason: "NON_DELIVERY",
        description: "This seller did not deliver after payment confirmation.",
      }),
      { params: Promise.resolve({ id: "esc_1" }) }
    );

    expect(response.status).toBe(401);
  });

  it("returns 403 when user is not part of escrow", async () => {
    mockedAuth.mockResolvedValue({ user: { id: "user_1" } } as never);
    mockedDb.escrow.findUnique.mockResolvedValue({
      id: "esc_1",
      buyerId: "buyer_1",
      sellerId: "seller_1",
      status: "FUNDED",
    } as never);

    const response = await POST(
      makeRequest({
        reason: "NON_DELIVERY",
        description: "This seller did not deliver after payment confirmation.",
      }),
      { params: Promise.resolve({ id: "esc_1" }) }
    );

    expect(response.status).toBe(403);
  });

  it("returns 400 when escrow is not disputable", async () => {
    mockedAuth.mockResolvedValue({ user: { id: "buyer_1" } } as never);
    mockedDb.escrow.findUnique.mockResolvedValue({
      id: "esc_1",
      buyerId: "buyer_1",
      sellerId: "seller_1",
      status: "AWAITING_PAYMENT",
    } as never);

    const response = await POST(
      makeRequest({
        reason: "NON_DELIVERY",
        description: "This seller did not deliver after payment confirmation.",
      }),
      { params: Promise.resolve({ id: "esc_1" }) }
    );

    expect(response.status).toBe(400);
  });

  it("returns 409 when open dispute already exists", async () => {
    mockedAuth.mockResolvedValue({ user: { id: "buyer_1" } } as never);
    mockedDb.escrow.findUnique.mockResolvedValue({
      id: "esc_1",
      buyerId: "buyer_1",
      sellerId: "seller_1",
      status: "FUNDED",
    } as never);
    mockedDb.dispute.findFirst.mockResolvedValue({ id: "dsp_existing" } as never);

    const response = await POST(
      makeRequest({
        reason: "NON_DELIVERY",
        description: "This seller did not deliver after payment confirmation.",
      }),
      { params: Promise.resolve({ id: "esc_1" }) }
    );

    expect(response.status).toBe(409);
  });

  it("creates dispute and transitions escrow to DISPUTED", async () => {
    mockedAuth.mockResolvedValue({ user: { id: "buyer_1" } } as never);
    mockedDb.escrow.findUnique.mockResolvedValue({
      id: "esc_1",
      buyerId: "buyer_1",
      sellerId: "seller_1",
      status: "FUNDED",
    } as never);
    mockedDb.dispute.findFirst.mockResolvedValue(null);
    mockedTransitionEscrow.mockResolvedValue({ id: "esc_1" } as never);

    const response = await POST(
      makeRequest({
        reason: "NON_DELIVERY",
        description: "This seller did not deliver after payment confirmation.",
      }),
      { params: Promise.resolve({ id: "esc_1" }) }
    );
    const payload = await response.json();

    expect(response.status).toBe(201);
    expect(payload.message).toBe("Dispute opened");
    expect(mockedTransitionEscrow).toHaveBeenCalledWith(
      "esc_1",
      "DISPUTED",
      "buyer_1",
      "Dispute opened: NON_DELIVERY"
    );
  });
});
