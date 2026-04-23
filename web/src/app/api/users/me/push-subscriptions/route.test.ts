import { beforeEach, describe, expect, it, vi } from "vitest";
import type { NextRequest } from "next/server";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { authenticateMobileAccessToken } from "@/lib/mobile-auth";
import { consumeRateLimit } from "@/lib/rate-limit";
import { DELETE, GET, POST } from "./route";

vi.mock("@/lib/auth", () => ({
  auth: vi.fn(),
}));

vi.mock("@/lib/db", () => ({
  db: {
    pushSubscription: {
      findMany: vi.fn(),
      upsert: vi.fn(),
      deleteMany: vi.fn(),
    },
    notificationPreference: {
      upsert: vi.fn(),
    },
  },
}));

vi.mock("@/lib/mobile-auth", () => ({
  authenticateMobileAccessToken: vi.fn(),
  readBearerToken: vi.fn((value: string | null) => {
    if (!value || !value.toLowerCase().startsWith("bearer ")) return null;
    return value.slice(7).trim() || null;
  }),
}));

vi.mock("@/lib/rate-limit", () => ({
  consumeRateLimit: vi.fn(),
  getRequestIp: vi.fn(() => "127.0.0.1"),
}));

function makeRequest(
  method: "GET" | "POST" | "DELETE",
  body?: Record<string, unknown>,
  headers?: Record<string, string>
): NextRequest {
  return new Request("http://localhost/api/users/me/push-subscriptions", {
    method,
    headers: { "content-type": "application/json", ...(headers ?? {}) },
    body: body ? JSON.stringify(body) : undefined,
  }) as unknown as NextRequest;
}

describe("/api/users/me/push-subscriptions", () => {
  const mockedAuth = vi.mocked(auth);
  const mockedDb = vi.mocked(db, true);
  const mockedMobileAuth = vi.mocked(authenticateMobileAccessToken);
  const mockedConsumeRateLimit = vi.mocked(consumeRateLimit);

  beforeEach(() => {
    vi.clearAllMocks();
    mockedConsumeRateLimit.mockResolvedValue({
      allowed: true,
      retryAfterMs: 0,
    } as never);
    mockedMobileAuth.mockResolvedValue(null);
  });

  it("GET returns 401 when unauthenticated", async () => {
    mockedAuth.mockResolvedValue(null);
    const response = await GET(makeRequest("GET"));
    expect(response.status).toBe(401);
  });

  it("POST upserts a push subscription", async () => {
    mockedAuth.mockResolvedValue({ user: { id: "user_1" } } as never);
    mockedDb.pushSubscription.upsert.mockResolvedValue({
      id: "ps_1",
      endpoint: "https://example.push/abc",
      userAgent: "test-agent",
      lastSeenAt: new Date(),
      updatedAt: new Date(),
    } as never);

    const response = await POST(
      makeRequest("POST", {
        endpoint: "https://example.push/abc",
        keys: {
          p256dh: "p256dh",
          auth: "auth",
        },
      })
    );
    const payload = await response.json();

    expect(response.status).toBe(200);
    expect(payload.subscription.id).toBe("ps_1");
    expect(mockedDb.pushSubscription.upsert).toHaveBeenCalledTimes(1);
    expect(mockedDb.notificationPreference.upsert).toHaveBeenCalledTimes(1);
  });

  it("DELETE removes a subscription by endpoint", async () => {
    mockedAuth.mockResolvedValue({ user: { id: "user_1" } } as never);
    mockedDb.pushSubscription.deleteMany.mockResolvedValue({ count: 1 } as never);

    const response = await DELETE(
      makeRequest("DELETE", { endpoint: "https://example.push/abc" })
    );
    const payload = await response.json();

    expect(response.status).toBe(200);
    expect(payload.removed).toBe(1);
    expect(mockedDb.pushSubscription.deleteMany).toHaveBeenCalledWith({
      where: {
        userId: "user_1",
        endpoint: "https://example.push/abc",
      },
    });
  });

  it("POST accepts mobile bearer auth and Expo token payload", async () => {
    mockedAuth.mockResolvedValue(null);
    mockedMobileAuth.mockResolvedValue({
      sessionId: "mobile_session_1",
      user: {
        id: "mobile_user_1",
        email: "mobile@example.com",
        name: "Mobile User",
        role: "BUYER",
        kycStatus: "VERIFIED",
      },
    } as never);

    mockedDb.pushSubscription.upsert.mockResolvedValue({
      id: "ps_mobile_1",
      endpoint: "https://expo.push/token/ExponentPushToken%5Babc123%5D",
      userAgent: "expo-go",
      lastSeenAt: new Date(),
      updatedAt: new Date(),
    } as never);

    const response = await POST(
      makeRequest(
        "POST",
        {
          provider: "expo",
          expoPushToken: "ExponentPushToken[abc123]",
        },
        {
          authorization: "Bearer mobile_access_token",
        }
      )
    );
    const payload = await response.json();

    expect(response.status).toBe(200);
    expect(payload.subscription.provider).toBe("expo");
    expect(mockedDb.pushSubscription.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        create: expect.objectContaining({
          userId: "mobile_user_1",
          p256dh: "expo",
        }),
      })
    );
  });
});
