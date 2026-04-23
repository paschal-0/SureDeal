import { beforeEach, describe, expect, it, vi } from "vitest";
import type { NextRequest } from "next/server";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { GET, PATCH } from "./route";

vi.mock("@/lib/auth", () => ({
  auth: vi.fn(),
}));

vi.mock("@/lib/db", () => ({
  db: {
    notificationPreference: {
      findUnique: vi.fn(),
      upsert: vi.fn(),
    },
  },
}));

function makePatchRequest(body: Record<string, unknown>): NextRequest {
  return new Request("http://localhost/api/users/me/notification-preferences", {
    method: "PATCH",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  }) as unknown as NextRequest;
}

function makeGetRequest(): NextRequest {
  return new Request("http://localhost/api/users/me/notification-preferences", {
    method: "GET",
  }) as unknown as NextRequest;
}

describe("/api/users/me/notification-preferences", () => {
  const mockedAuth = vi.mocked(auth);
  const mockedDb = vi.mocked(db, true);

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("GET returns 401 when unauthenticated", async () => {
    mockedAuth.mockResolvedValue(null);
    const response = await GET(makeGetRequest());
    expect(response.status).toBe(401);
  });

  it("GET returns defaults when preference row does not exist", async () => {
    mockedAuth.mockResolvedValue({ user: { id: "user_1" } } as never);
    mockedDb.notificationPreference.findUnique.mockResolvedValue(null);

    const response = await GET(makeGetRequest());
    const payload = await response.json();

    expect(response.status).toBe(200);
    expect(payload.preferences.inAppEnabled).toBe(true);
    expect(payload.preferences.emailEnabled).toBe(true);
    expect(payload.preferences.smsEnabled).toBe(false);
    expect(payload.preferences.pushEnabled).toBe(false);
  });

  it("PATCH validates request body", async () => {
    mockedAuth.mockResolvedValue({ user: { id: "user_1" } } as never);
    const response = await PATCH(makePatchRequest({}));
    expect(response.status).toBe(400);
  });

  it("PATCH upserts preferences", async () => {
    mockedAuth.mockResolvedValue({ user: { id: "user_1" } } as never);
    mockedDb.notificationPreference.upsert.mockResolvedValue({
      inAppEnabled: true,
      emailEnabled: false,
      smsEnabled: true,
      pushEnabled: true,
      updatedAt: new Date(),
    } as never);

    const response = await PATCH(
      makePatchRequest({ emailEnabled: false, smsEnabled: true, pushEnabled: true })
    );
    const payload = await response.json();

    expect(response.status).toBe(200);
    expect(payload.preferences.emailEnabled).toBe(false);
    expect(payload.preferences.smsEnabled).toBe(true);
    expect(payload.preferences.pushEnabled).toBe(true);
  });
});
