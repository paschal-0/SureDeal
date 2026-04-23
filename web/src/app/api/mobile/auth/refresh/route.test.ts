import { beforeEach, describe, expect, it, vi } from "vitest";
import type { NextRequest } from "next/server";
import { refreshMobileSession } from "@/lib/mobile-auth";
import { POST } from "./route";

vi.mock("@/lib/mobile-auth", () => ({
  refreshMobileSession: vi.fn(),
}));

vi.mock("@/lib/rate-limit", () => ({
  consumeRateLimit: vi.fn(async () => ({
    allowed: true,
    remaining: 20,
    retryAfterMs: 1000,
    source: "memory",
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
  return new Request("http://localhost/api/mobile/auth/refresh", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  }) as unknown as NextRequest;
}

describe("POST /api/mobile/auth/refresh", () => {
  const mockedRefresh = vi.mocked(refreshMobileSession);

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("returns 401 for invalid refresh token", async () => {
    mockedRefresh.mockResolvedValueOnce(null);

    const response = await POST(makeRequest({ refreshToken: "x".repeat(24) }));
    expect(response.status).toBe(401);
  });

  it("returns new tokens for valid refresh token", async () => {
    mockedRefresh.mockResolvedValueOnce({
      user: {
        id: "user_1",
        email: "buyer@test.com",
        name: "Buyer",
        role: "BUYER",
        kycStatus: "VERIFIED",
      },
      tokens: {
        accessToken: "new_access",
        refreshToken: "new_refresh",
        accessTokenExpiresAt: new Date().toISOString(),
        refreshTokenExpiresAt: new Date().toISOString(),
      },
    });

    const response = await POST(makeRequest({ refreshToken: "x".repeat(24) }));
    const payload = await response.json();

    expect(response.status).toBe(200);
    expect(payload.accessToken).toBe("new_access");
    expect(payload.refreshToken).toBe("new_refresh");
  });
});

