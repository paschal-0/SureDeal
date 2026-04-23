import { beforeEach, describe, expect, it, vi } from "vitest";
import type { NextRequest } from "next/server";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { initiateEscrowPayout } from "@/lib/escrow-engine";
import { runIdempotentJson } from "@/lib/idempotency";
import { consumeRateLimit } from "@/lib/rate-limit";
import { RiskBlockedError } from "@/lib/risk-engine";
import { POST } from "./route";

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
  initiateEscrowPayout: vi.fn(),
}));

vi.mock("@/lib/rate-limit", () => ({
  consumeRateLimit: vi.fn(async () => ({
    allowed: true,
    remaining: 19,
    retryAfterMs: 1_000,
  })),
  getRequestIp: vi.fn(() => "127.0.0.1"),
}));

vi.mock("@/lib/idempotency", () => ({
  runIdempotentJson: vi.fn(async ({ execute }) => {
    const result = await execute();
    return Response.json(result.body, { status: result.status });
  }),
}));

function makeRequest(headers: Record<string, string> = {}): NextRequest {
  return new Request("http://localhost/api/escrows/esc_1/settle", {
    method: "POST",
    headers,
  }) as unknown as NextRequest;
}

describe("POST /api/escrows/[id]/settle", () => {
  const mockedAuth = vi.mocked(auth);
  const mockedDb = vi.mocked(db, true);
  const mockedInitiateEscrowPayout = vi.mocked(initiateEscrowPayout);
  const mockedRunIdempotentJson = vi.mocked(runIdempotentJson);
  const mockedConsumeRateLimit = vi.mocked(consumeRateLimit);

  beforeEach(() => {
    vi.clearAllMocks();
    mockedConsumeRateLimit.mockResolvedValue({
      allowed: true,
      remaining: 19,
      retryAfterMs: 1_000,
      source: "memory",
    } as never);
  });

  it("returns 401 when unauthenticated", async () => {
    mockedAuth.mockResolvedValue(null);

    const response = await POST(makeRequest(), {
      params: Promise.resolve({ id: "esc_1" }),
    });

    expect(response.status).toBe(401);
    expect(mockedRunIdempotentJson).not.toHaveBeenCalled();
  });

  it("returns 429 when rate limited", async () => {
    mockedAuth.mockResolvedValue({ user: { id: "buyer_1", role: "BUYER" } } as never);
    mockedConsumeRateLimit.mockResolvedValue({
      allowed: false,
      remaining: 0,
      retryAfterMs: 20_000,
      source: "memory",
    } as never);

    const response = await POST(makeRequest(), {
      params: Promise.resolve({ id: "esc_1" }),
    });

    expect(response.status).toBe(429);
    expect(mockedRunIdempotentJson).not.toHaveBeenCalled();
  });

  it("returns 404 when escrow does not exist", async () => {
    mockedAuth.mockResolvedValue({ user: { id: "buyer_1", role: "BUYER" } } as never);
    mockedDb.escrow.findUnique.mockResolvedValue(null);

    const response = await POST(makeRequest(), {
      params: Promise.resolve({ id: "esc_missing" }),
    });

    expect(response.status).toBe(404);
    expect(mockedInitiateEscrowPayout).not.toHaveBeenCalled();
  });

  it("returns 403 when requester is neither buyer nor admin", async () => {
    mockedAuth.mockResolvedValue({ user: { id: "seller_1", role: "SELLER" } } as never);
    mockedDb.escrow.findUnique.mockResolvedValue({
      id: "esc_1",
      buyerId: "buyer_1",
    } as never);

    const response = await POST(makeRequest(), {
      params: Promise.resolve({ id: "esc_1" }),
    });

    expect(response.status).toBe(403);
    expect(mockedInitiateEscrowPayout).not.toHaveBeenCalled();
  });

  it("initiates payout and returns success payload", async () => {
    mockedAuth.mockResolvedValue({ user: { id: "buyer_1", role: "BUYER" } } as never);
    mockedDb.escrow.findUnique.mockResolvedValue({
      id: "esc_1",
      buyerId: "buyer_1",
    } as never);
    mockedInitiateEscrowPayout.mockResolvedValue({
      initiated: true,
      settled: false,
    } as never);

    const response = await POST(
      makeRequest({ "idempotency-key": "settle-op-1234" }),
      {
        params: Promise.resolve({ id: "esc_1" }),
      }
    );
    const payload = await response.json();

    expect(response.status).toBe(200);
    expect(payload.message).toBe("Payout initiated");
    expect(mockedInitiateEscrowPayout).toHaveBeenCalledWith(
      "esc_1",
      expect.objectContaining({
        initiatedById: "buyer_1",
        source: "api.escrow.settle",
      })
    );
    expect(mockedRunIdempotentJson).toHaveBeenCalledWith(
      expect.objectContaining({
        key: "settle-op-1234",
        scope: "escrow:settle:esc_1",
      })
    );
  });

  it("returns 400 when payout initiation throws", async () => {
    mockedAuth.mockResolvedValue({ user: { id: "buyer_1", role: "BUYER" } } as never);
    mockedDb.escrow.findUnique.mockResolvedValue({
      id: "esc_1",
      buyerId: "buyer_1",
    } as never);
    mockedInitiateEscrowPayout.mockRejectedValue(new Error("Payout unavailable"));

    const response = await POST(makeRequest(), {
      params: Promise.resolve({ id: "esc_1" }),
    });
    const payload = await response.json();

    expect(response.status).toBe(400);
    expect(payload.error).toBe("Payout unavailable");
  });

  it("returns risk payload when payout is blocked by risk controls", async () => {
    mockedAuth.mockResolvedValue({ user: { id: "buyer_1", role: "BUYER" } } as never);
    mockedDb.escrow.findUnique.mockResolvedValue({
      id: "esc_1",
      buyerId: "buyer_1",
    } as never);
    mockedInitiateEscrowPayout.mockRejectedValue(
      new RiskBlockedError({
        action: "MANUAL_REVIEW_HOLD",
        event: "PAYOUT_INIT",
        score: 67,
        summary: "manual hold",
        actorId: "buyer_1",
        subjectUserId: "seller_1",
        ipAddress: "127.0.0.1",
        evaluatedAt: new Date().toISOString(),
        triggeredRules: [{ ruleId: "velocity.event_spike_1h", points: 14, reason: "spike" }],
      })
    );

    const response = await POST(makeRequest(), {
      params: Promise.resolve({ id: "esc_1" }),
    });
    const payload = await response.json();

    expect(response.status).toBe(423);
    expect(payload.code).toBe("RISK_MANUAL_REVIEW_HOLD");
  });
});
