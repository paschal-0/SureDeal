import { describe, expect, it, vi } from "vitest";
import type { NextRequest } from "next/server";
import {
  revokeMobileSessionByAccessToken,
  revokeMobileSessionByRefreshToken,
} from "@/lib/mobile-auth";
import { POST } from "./route";

vi.mock("@/lib/mobile-auth", () => ({
  revokeMobileSessionByAccessToken: vi.fn(async () => true),
  revokeMobileSessionByRefreshToken: vi.fn(async () => true),
  readBearerToken: vi.fn((value: string | null) => {
    if (!value) return null;
    return value.replace(/^Bearer\s+/i, "");
  }),
}));

vi.mock("@/lib/logger", () => ({
  logger: {
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    debug: vi.fn(),
  },
}));

function makeRequest(
  body: Record<string, unknown>,
  authHeader?: string
): NextRequest {
  return new Request("http://localhost/api/mobile/auth/logout", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      ...(authHeader ? { authorization: authHeader } : {}),
    },
    body: JSON.stringify(body),
  }) as unknown as NextRequest;
}

describe("POST /api/mobile/auth/logout", () => {
  it("returns 400 when no token provided", async () => {
    const response = await POST(makeRequest({}));
    expect(response.status).toBe(400);
  });

  it("revokes by refresh token", async () => {
    const response = await POST(makeRequest({ refreshToken: "x".repeat(24) }));
    const payload = await response.json();

    expect(response.status).toBe(200);
    expect(payload.revoked).toBe(true);
    expect(vi.mocked(revokeMobileSessionByRefreshToken)).toHaveBeenCalled();
  });

  it("revokes by bearer token", async () => {
    const response = await POST(makeRequest({}, "Bearer access_token"));
    const payload = await response.json();

    expect(response.status).toBe(200);
    expect(payload.revoked).toBe(true);
    expect(vi.mocked(revokeMobileSessionByAccessToken)).toHaveBeenCalled();
  });
});

