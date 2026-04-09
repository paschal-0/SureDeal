import { beforeEach, describe, expect, it, vi } from "vitest";
import type { NextRequest } from "next/server";
import { NotificationType } from "@prisma/client";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { GET, PATCH } from "./route";

vi.mock("@/lib/auth", () => ({
  auth: vi.fn(),
}));

vi.mock("@/lib/db", () => ({
  db: {
    notification: {
      findMany: vi.fn(),
      count: vi.fn(),
      updateMany: vi.fn(),
    },
  },
}));

function makeGetRequest(query = ""): NextRequest {
  return new Request(`http://localhost/api/notifications${query}`, {
    method: "GET",
  }) as unknown as NextRequest;
}

function makePatchRequest(body: Record<string, unknown>): NextRequest {
  return new Request("http://localhost/api/notifications", {
    method: "PATCH",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  }) as unknown as NextRequest;
}

describe("/api/notifications", () => {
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

  it("GET returns notifications and unread count", async () => {
    mockedAuth.mockResolvedValue({ user: { id: "user_1" } } as never);
    mockedDb.notification.findMany.mockResolvedValue([
      { id: "n_1", title: "Escrow funded" },
    ] as never);
    mockedDb.notification.count
      .mockResolvedValueOnce(5 as never)
      .mockResolvedValueOnce(2 as never);

    const response = await GET(makeGetRequest("?page=1&limit=10"));
    const payload = await response.json();

    expect(response.status).toBe(200);
    expect(payload.notifications).toHaveLength(1);
    expect(payload.unreadCount).toBe(2);
    expect(payload.total).toBe(5);
  });

  it("GET applies read/type/query filters", async () => {
    mockedAuth.mockResolvedValue({ user: { id: "user_1" } } as never);
    mockedDb.notification.findMany.mockResolvedValue([] as never);
    mockedDb.notification.count
      .mockResolvedValueOnce(0 as never)
      .mockResolvedValueOnce(1 as never);

    const response = await GET(
      makeGetRequest(`?page=2&limit=15&read=unread&type=${NotificationType.DISPUTE_RESOLVED}&q=dispute`)
    );

    expect(response.status).toBe(200);
    expect(mockedDb.notification.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        skip: 15,
        take: 15,
        where: expect.objectContaining({
          userId: "user_1",
          read: false,
          type: NotificationType.DISPUTE_RESOLVED,
          OR: expect.any(Array),
        }),
      })
    );
  });

  it("GET ignores invalid read/type filters", async () => {
    mockedAuth.mockResolvedValue({ user: { id: "user_1" } } as never);
    mockedDb.notification.findMany.mockResolvedValue([] as never);
    mockedDb.notification.count
      .mockResolvedValueOnce(0 as never)
      .mockResolvedValueOnce(0 as never);

    const response = await GET(makeGetRequest("?read=invalid&type=UNKNOWN"));

    expect(response.status).toBe(200);
    expect(mockedDb.notification.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          userId: "user_1",
        }),
      })
    );
    const whereArg = mockedDb.notification.findMany.mock.calls[0]?.[0]?.where;
    expect(whereArg.read).toBeUndefined();
    expect(whereArg.type).toBeUndefined();
  });

  it("PATCH returns 400 for invalid payload", async () => {
    mockedAuth.mockResolvedValue({ user: { id: "user_1" } } as never);

    const response = await PATCH(makePatchRequest({}));
    expect(response.status).toBe(400);
  });

  it("PATCH marks notifications as read", async () => {
    mockedAuth.mockResolvedValue({ user: { id: "user_1" } } as never);
    mockedDb.notification.updateMany.mockResolvedValue({ count: 3 } as never);

    const response = await PATCH(makePatchRequest({ markAll: true }));
    const payload = await response.json();

    expect(response.status).toBe(200);
    expect(payload.updated).toBe(3);
    expect(mockedDb.notification.updateMany).toHaveBeenCalled();
  });
});
