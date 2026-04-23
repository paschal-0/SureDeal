import { beforeEach, describe, expect, it, vi } from "vitest";
import type { NextRequest } from "next/server";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import {
  confirmDelivery,
  initiateEscrowPayout,
  markDelivered,
  transitionEscrow,
} from "@/lib/escrow-engine";
import { runIdempotentJson } from "@/lib/idempotency";
import { consumeRateLimit } from "@/lib/rate-limit";
import { GET, PATCH } from "./route";

vi.mock("@/lib/auth", () => ({
  auth: vi.fn(),
}));

vi.mock("@/lib/db", () => ({
  db: {
    escrow: {
      findUnique: vi.fn(),
    },
  },
}));

vi.mock("@/lib/escrow-engine", () => ({
  transitionEscrow: vi.fn(),
  markDelivered: vi.fn(),
  confirmDelivery: vi.fn(),
  initiateEscrowPayout: vi.fn(),
}));

vi.mock("@/lib/rate-limit", () => ({
  consumeRateLimit: vi.fn(async () => ({
    allowed: true,
    remaining: 29,
    retryAfterMs: 1000,
  })),
  getRequestIp: vi.fn(() => "127.0.0.1"),
}));

vi.mock("@/lib/idempotency", () => ({
  runIdempotentJson: vi.fn(async ({ execute }) => {
    const result = await execute();
    return Response.json(result.body, { status: result.status });
  }),
}));

function makeGetRequest(): NextRequest {
  return new Request("http://localhost/api/escrows/esc_1", {
    method: "GET",
  }) as unknown as NextRequest;
}

function makePatchRequest(
  body: Record<string, unknown>,
  headers: Record<string, string> = {}
): NextRequest {
  return new Request("http://localhost/api/escrows/esc_1", {
    method: "PATCH",
    headers: {
      "content-type": "application/json",
      ...headers,
    },
    body: JSON.stringify(body),
  }) as unknown as NextRequest;
}

describe("/api/escrows/[id]", () => {
  const mockedAuth = vi.mocked(auth);
  const mockedDb = vi.mocked(db, true);
  const mockedTransitionEscrow = vi.mocked(transitionEscrow);
  const mockedMarkDelivered = vi.mocked(markDelivered);
  const mockedConfirmDelivery = vi.mocked(confirmDelivery);
  const mockedInitiateEscrowPayout = vi.mocked(initiateEscrowPayout);
  const mockedRunIdempotentJson = vi.mocked(runIdempotentJson);
  const mockedConsumeRateLimit = vi.mocked(consumeRateLimit);

  beforeEach(() => {
    vi.clearAllMocks();
    mockedConsumeRateLimit.mockResolvedValue({
      allowed: true,
      remaining: 29,
      retryAfterMs: 1000,
    } as never);
  });

  it("returns 401 for unauthenticated GET", async () => {
    mockedAuth.mockResolvedValue(null);

    const response = await GET(makeGetRequest(), {
      params: Promise.resolve({ id: "esc_1" }),
    });

    expect(response.status).toBe(401);
  });

  it("returns 404 when escrow does not exist", async () => {
    mockedAuth.mockResolvedValue({ user: { id: "buyer_1", role: "BUYER" } } as never);
    mockedDb.escrow.findUnique.mockResolvedValue(null);

    const response = await GET(makeGetRequest(), {
      params: Promise.resolve({ id: "esc_missing" }),
    });

    expect(response.status).toBe(404);
  });

  it("returns 403 for non-party non-admin GET", async () => {
    mockedAuth.mockResolvedValue({ user: { id: "user_1", role: "BUYER" } } as never);
    mockedDb.escrow.findUnique.mockResolvedValue({
      id: "esc_1",
      buyerId: "buyer_1",
      sellerId: "seller_1",
    } as never);

    const response = await GET(makeGetRequest(), {
      params: Promise.resolve({ id: "esc_1" }),
    });

    expect(response.status).toBe(403);
  });

  it("allows admin GET access", async () => {
    mockedAuth.mockResolvedValue({ user: { id: "admin_1", role: "ADMIN" } } as never);
    mockedDb.escrow.findUnique.mockResolvedValue({
      id: "esc_1",
      buyerId: "buyer_1",
      sellerId: "seller_1",
      seller: {
        id: "seller_1",
        name: "Seller",
        email: "seller@example.com",
        image: null,
        bankName: "Bank",
        bankAccountNo: "0123456789",
      },
    } as never);

    const response = await GET(makeGetRequest(), {
      params: Promise.resolve({ id: "esc_1" }),
    });
    const payload = await response.json();

    expect(response.status).toBe(200);
    expect(payload.escrow.id).toBe("esc_1");
    expect(payload.escrow.seller.bankAccountNo).toBeUndefined();
    expect(payload.escrow.seller.bankAccountNoMasked).toBe("******6789");
  });

  it("returns 401 for unauthenticated PATCH", async () => {
    mockedAuth.mockResolvedValue(null);

    const response = await PATCH(makePatchRequest({ action: "cancel" }), {
      params: Promise.resolve({ id: "esc_1" }),
    });

    expect(response.status).toBe(401);
  });

  it("returns 429 when PATCH is rate limited", async () => {
    mockedAuth.mockResolvedValue({ user: { id: "buyer_1", role: "BUYER" } } as never);
    mockedConsumeRateLimit.mockResolvedValue({
      allowed: false,
      remaining: 0,
      retryAfterMs: 15000,
    } as never);

    const response = await PATCH(makePatchRequest({ action: "cancel" }), {
      params: Promise.resolve({ id: "esc_1" }),
    });

    expect(response.status).toBe(429);
    expect(mockedRunIdempotentJson).not.toHaveBeenCalled();
  });

  it("returns 400 on invalid PATCH action", async () => {
    mockedAuth.mockResolvedValue({ user: { id: "buyer_1", role: "BUYER" } } as never);

    const response = await PATCH(makePatchRequest({ action: "ship_now" }), {
      params: Promise.resolve({ id: "esc_1" }),
    });

    expect(response.status).toBe(400);
    expect(mockedRunIdempotentJson).not.toHaveBeenCalled();
  });

  it("executes mark_delivered action via idempotent wrapper", async () => {
    mockedAuth.mockResolvedValue({ user: { id: "seller_1", role: "SELLER" } } as never);
    mockedMarkDelivered.mockResolvedValue({ id: "esc_1", status: "DELIVERED" } as never);

    const response = await PATCH(
      makePatchRequest({ action: "mark_delivered" }, { "idempotency-key": "escrow-op-1234" }),
      {
        params: Promise.resolve({ id: "esc_1" }),
      }
    );
    const payload = await response.json();

    expect(response.status).toBe(200);
    expect(payload.payoutInitiated).toBe(false);
    expect(mockedMarkDelivered).toHaveBeenCalledWith("esc_1", "seller_1");
    expect(mockedRunIdempotentJson).toHaveBeenCalledWith(
      expect.objectContaining({
        key: "escrow-op-1234",
        scope: "escrow:update:esc_1",
      })
    );
  });

  it("keeps confirm_delivery successful even when payout initiation fails", async () => {
    mockedAuth.mockResolvedValue({ user: { id: "buyer_1", role: "BUYER" } } as never);
    mockedConfirmDelivery.mockResolvedValue({ id: "esc_1", status: "COMPLETED" } as never);
    mockedInitiateEscrowPayout.mockRejectedValue(new Error("transfer unavailable"));

    const response = await PATCH(makePatchRequest({ action: "confirm_delivery" }), {
      params: Promise.resolve({ id: "esc_1" }),
    });
    const payload = await response.json();

    expect(response.status).toBe(200);
    expect(payload.payoutInitiated).toBe(false);
    expect(mockedConfirmDelivery).toHaveBeenCalledWith("esc_1", "buyer_1");
  });

  it("uses cancel reason when provided", async () => {
    mockedAuth.mockResolvedValue({ user: { id: "buyer_1", role: "BUYER" } } as never);
    mockedTransitionEscrow.mockResolvedValue({ id: "esc_1", status: "CANCELLED" } as never);

    const response = await PATCH(
      makePatchRequest({ action: "cancel", reason: "Changed my mind" }),
      {
        params: Promise.resolve({ id: "esc_1" }),
      }
    );

    expect(response.status).toBe(200);
    expect(mockedTransitionEscrow).toHaveBeenCalledWith(
      "esc_1",
      "CANCELLED",
      "buyer_1",
      "Changed my mind"
    );
  });
});
