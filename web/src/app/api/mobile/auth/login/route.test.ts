import { beforeEach, describe, expect, it, vi } from "vitest";
import type { NextRequest } from "next/server";
import bcrypt from "bcryptjs";
import { db } from "@/lib/db";
import { issueMobileSession } from "@/lib/mobile-auth";
import { runRiskAssessment } from "@/lib/risk-engine";
import { POST } from "./route";

vi.mock("@/lib/db", () => ({
  db: {
    user: {
      findUnique: vi.fn(),
      update: vi.fn(),
    },
  },
}));

vi.mock("@/lib/mobile-auth", () => ({
  issueMobileSession: vi.fn(),
}));

vi.mock("@/lib/rate-limit", () => ({
  consumeRateLimit: vi.fn(async () => ({
    allowed: true,
    remaining: 9,
    retryAfterMs: 1000,
    source: "memory",
  })),
  getRequestIp: vi.fn(() => "127.0.0.1"),
}));

vi.mock("@/lib/risk-engine", () => ({
  runRiskAssessment: vi.fn(),
  isRiskBlockedError: vi.fn(() => false),
  buildRiskBlockedResponse: vi.fn(() => ({ error: "blocked" })),
  getRiskDecisionHttpStatus: vi.fn(() => 403),
}));

vi.mock("@/lib/logger", () => ({
  logger: {
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    debug: vi.fn(),
  },
}));

vi.mock("@/lib/encryption", () => ({
  decryptNullable: vi.fn(() => "SECRET"),
}));

vi.mock("@/lib/totp", () => ({
  verifyTotpCode: vi.fn(() => true),
}));

vi.mock("bcryptjs", () => ({
  default: {
    compare: vi.fn(),
  },
}));

function makeRequest(body: Record<string, unknown>): NextRequest {
  return new Request("http://localhost/api/mobile/auth/login", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  }) as unknown as NextRequest;
}

describe("POST /api/mobile/auth/login", () => {
  const mockedDb = vi.mocked(db, true);
  const mockedBcrypt = vi.mocked(bcrypt);
  const mockedIssueMobileSession = vi.mocked(issueMobileSession);
  const mockedRisk = vi.mocked(runRiskAssessment);

  beforeEach(() => {
    vi.clearAllMocks();
    mockedBcrypt.compare.mockResolvedValue(true as never);
    mockedRisk.mockResolvedValue({
      action: "ALLOW",
      event: "LOGIN_ATTEMPT",
      score: 4,
      triggeredRules: [],
      summary: "ok",
      actorId: "user_1",
      subjectUserId: "user_1",
      ipAddress: "127.0.0.1",
      evaluatedAt: new Date().toISOString(),
    } as never);
    mockedIssueMobileSession.mockResolvedValue({
      accessToken: "sdm_at_test",
      accessTokenExpiresAt: new Date(Date.now() + 10 * 60 * 1000).toISOString(),
      refreshToken: "sdm_rt_test",
      refreshTokenExpiresAt: new Date(
        Date.now() + 7 * 24 * 60 * 60 * 1000
      ).toISOString(),
    } as never);
  });

  it("returns 401 for invalid credentials", async () => {
    mockedDb.user.findUnique.mockResolvedValueOnce(null as never);

    const response = await POST(
      makeRequest({ email: "buyer@test.com", password: "secret" })
    );

    expect(response.status).toBe(401);
  });

  it("returns 403 for admin account", async () => {
    mockedDb.user.findUnique.mockResolvedValueOnce({
      id: "admin_1",
      email: "admin@test.com",
      name: "Admin",
      role: "SUPER_ADMIN",
      kycStatus: "VERIFIED",
      password: "hashed",
      accountState: "ACTIVE",
      emailVerified: new Date(),
      mfaEnabled: false,
      mfaSecret: null,
    } as never);

    const response = await POST(
      makeRequest({ email: "admin@test.com", password: "secret" })
    );

    expect(response.status).toBe(403);
  });

  it("returns access and refresh tokens for valid buyer account", async () => {
    mockedDb.user.findUnique.mockResolvedValueOnce({
      id: "user_1",
      email: "buyer@test.com",
      name: "Buyer",
      role: "BUYER",
      kycStatus: "VERIFIED",
      password: "hashed",
      accountState: "ACTIVE",
      emailVerified: new Date(),
      mfaEnabled: false,
      mfaSecret: null,
    } as never);

    const response = await POST(
      makeRequest({ email: "buyer@test.com", password: "StrongPass1" })
    );
    const payload = await response.json();

    expect(response.status).toBe(200);
    expect(payload.accessToken).toBe("sdm_at_test");
    expect(payload.refreshToken).toBe("sdm_rt_test");
    expect(payload.user.role).toBe("BUYER");
    expect(mockedDb.user.update).toHaveBeenCalled();
    expect(mockedIssueMobileSession).toHaveBeenCalledWith(
      "user_1",
      expect.any(Object)
    );
  });
});

