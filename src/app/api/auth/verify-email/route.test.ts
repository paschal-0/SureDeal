import { beforeEach, describe, expect, it, vi } from "vitest";
import type { NextRequest } from "next/server";
import { db } from "@/lib/db";
import { verifyEmailOtp } from "@/lib/auth-tokens";
import { claimPendingEscrowInvitesForEmail } from "@/lib/escrow-engine";
import { consumeRateLimit } from "@/lib/rate-limit";
import { POST } from "./route";

vi.mock("@/lib/db", () => ({
  db: {
    user: {
      findUnique: vi.fn(),
    },
  },
}));

vi.mock("@/lib/auth-tokens", () => ({
  verifyEmailOtp: vi.fn(),
}));

vi.mock("@/lib/escrow-engine", () => ({
  claimPendingEscrowInvitesForEmail: vi.fn(async () => ({ createdEscrows: [] })),
}));

vi.mock("@/lib/rate-limit", () => ({
  consumeRateLimit: vi.fn(async () => ({
    allowed: true,
    remaining: 10,
    retryAfterMs: 1000,
  })),
  getRequestIp: vi.fn(() => "127.0.0.1"),
}));

vi.mock("@/lib/logger", () => ({
  logger: {
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    debug: vi.fn(),
  },
}));

function makeRequest(body: Record<string, unknown>): NextRequest {
  return new Request("http://localhost/api/auth/verify-email", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  }) as unknown as NextRequest;
}

describe("POST /api/auth/verify-email", () => {
  const mockedDb = vi.mocked(db, true);
  const mockedVerifyEmailOtp = vi.mocked(verifyEmailOtp);
  const mockedClaimPendingEscrowInvites = vi.mocked(claimPendingEscrowInvitesForEmail);
  const mockedRateLimit = vi.mocked(consumeRateLimit);

  beforeEach(() => {
    vi.clearAllMocks();
    mockedRateLimit.mockResolvedValue({
      allowed: true,
      remaining: 10,
      retryAfterMs: 1000,
      source: "memory",
    });
  });

  it("returns 429 when rate-limited", async () => {
    mockedRateLimit.mockResolvedValueOnce({
      allowed: false,
      remaining: 0,
      retryAfterMs: 1000,
      source: "memory",
    });

    const response = await POST(
      makeRequest({ email: "user@example.com", code: "123456" })
    );

    expect(response.status).toBe(429);
  });

  it("returns 400 on invalid payload", async () => {
    const response = await POST(
      makeRequest({ email: "user@example.com", code: "abc123" })
    );

    expect(response.status).toBe(400);
  });

  it("returns 400 when user does not exist", async () => {
    mockedDb.user.findUnique.mockResolvedValueOnce(null as never);

    const response = await POST(
      makeRequest({ email: "user@example.com", code: "123456" })
    );

    expect(response.status).toBe(400);
  });

  it("returns 200 when email is already verified", async () => {
    mockedDb.user.findUnique.mockResolvedValueOnce({
      id: "usr_1",
      emailVerified: new Date(),
    } as never);
    mockedClaimPendingEscrowInvites.mockResolvedValueOnce({
      createdEscrows: ["esc_1"],
    } as never);

    const response = await POST(
      makeRequest({ email: "user@example.com", code: "123456" })
    );
    const payload = await response.json();

    expect(response.status).toBe(200);
    expect(payload.claimedEscrows).toBe(1);
    expect(mockedVerifyEmailOtp).not.toHaveBeenCalled();
    expect(mockedClaimPendingEscrowInvites).toHaveBeenCalledWith({
      userId: "usr_1",
      email: "user@example.com",
    });
  });

  it("returns 400 when OTP is invalid", async () => {
    mockedDb.user.findUnique.mockResolvedValueOnce({
      id: "usr_1",
      emailVerified: null,
    } as never);
    mockedVerifyEmailOtp.mockResolvedValueOnce(false);

    const response = await POST(
      makeRequest({ email: "user@example.com", code: "123456" })
    );

    expect(response.status).toBe(400);
  });

  it("returns 200 when OTP is verified", async () => {
    mockedDb.user.findUnique.mockResolvedValueOnce({
      id: "usr_1",
      emailVerified: null,
    } as never);
    mockedVerifyEmailOtp.mockResolvedValueOnce(true);
    mockedClaimPendingEscrowInvites.mockResolvedValueOnce({
      createdEscrows: ["esc_1", "esc_2"],
    } as never);

    const response = await POST(
      makeRequest({ email: "user@example.com", code: "123456" })
    );
    const payload = await response.json();

    expect(response.status).toBe(200);
    expect(payload.message).toContain("verified");
    expect(payload.claimedEscrows).toBe(2);
    expect(mockedVerifyEmailOtp).toHaveBeenCalledWith("user@example.com", "123456");
    expect(mockedClaimPendingEscrowInvites).toHaveBeenCalledWith({
      userId: "usr_1",
      email: "user@example.com",
    });
  });
});
