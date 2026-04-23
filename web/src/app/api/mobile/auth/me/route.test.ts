import { describe, expect, it, vi } from "vitest";
import type { NextRequest } from "next/server";
import { authenticateMobileAccessToken } from "@/lib/mobile-auth";
import { GET } from "./route";

vi.mock("@/lib/mobile-auth", () => ({
  readBearerToken: vi.fn((value: string | null) => {
    if (!value || !value.toLowerCase().startsWith("bearer ")) return null;
    return value.slice(7).trim();
  }),
  authenticateMobileAccessToken: vi.fn(),
}));

function makeRequest(authHeader?: string): NextRequest {
  return new Request("http://localhost/api/mobile/auth/me", {
    method: "GET",
    headers: authHeader ? { authorization: authHeader } : {},
  }) as unknown as NextRequest;
}

describe("GET /api/mobile/auth/me", () => {
  it("returns 401 when authorization header is missing", async () => {
    const response = await GET(makeRequest());
    expect(response.status).toBe(401);
  });

  it("returns 401 when token is invalid", async () => {
    vi.mocked(authenticateMobileAccessToken).mockResolvedValueOnce(null);
    const response = await GET(makeRequest("Bearer bad_token"));
    expect(response.status).toBe(401);
  });

  it("returns current user when token is valid", async () => {
    vi.mocked(authenticateMobileAccessToken).mockResolvedValueOnce({
      sessionId: "mobile_session_1",
      user: {
        id: "user_1",
        email: "buyer@test.com",
        name: "Buyer",
        role: "BUYER",
        kycStatus: "VERIFIED",
      },
    });

    const response = await GET(makeRequest("Bearer good_token"));
    const payload = await response.json();

    expect(response.status).toBe(200);
    expect(payload.user.id).toBe("user_1");
    expect(payload.sessionId).toBe("mobile_session_1");
  });
});

