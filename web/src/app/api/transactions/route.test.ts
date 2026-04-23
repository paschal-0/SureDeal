import { beforeEach, describe, expect, it, vi } from "vitest";
import type { NextRequest } from "next/server";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { GET } from "./route";

vi.mock("@/lib/auth", () => ({
  auth: vi.fn(),
}));

vi.mock("@/lib/db", () => ({
  db: {
    transaction: {
      findMany: vi.fn(),
      count: vi.fn(),
    },
  },
}));

function makeRequest(query = ""): NextRequest {
  return new Request(`http://localhost/api/transactions${query}`, {
    method: "GET",
  }) as unknown as NextRequest;
}

describe("GET /api/transactions", () => {
  const mockedAuth = vi.mocked(auth);
  const mockedDb = vi.mocked(db, true);

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("returns 401 when unauthenticated", async () => {
    mockedAuth.mockResolvedValue(null);

    const response = await GET(makeRequest());
    expect(response.status).toBe(401);
  });

  it("returns 400 for invalid type filter", async () => {
    mockedAuth.mockResolvedValue({ user: { id: "user_1", role: "BUYER" } } as never);

    const response = await GET(makeRequest("?type=INVALID"));
    expect(response.status).toBe(400);
  });

  it("returns 400 for invalid date range filters", async () => {
    mockedAuth.mockResolvedValue({ user: { id: "user_1", role: "BUYER" } } as never);

    const response = await GET(makeRequest("?from=2026-99-99"));
    expect(response.status).toBe(400);
  });

  it("returns 403 when non-admin queries another user", async () => {
    mockedAuth.mockResolvedValue({ user: { id: "user_1", role: "BUYER" } } as never);

    const response = await GET(makeRequest("?userId=user_2"));
    expect(response.status).toBe(403);
  });

  it("returns paginated transactions for non-admin user", async () => {
    mockedAuth.mockResolvedValue({ user: { id: "user_1", role: "BUYER" } } as never);
    mockedDb.transaction.findMany.mockResolvedValue([
      { id: "txn_1", type: "FUNDING" },
    ] as never);
    mockedDb.transaction.count.mockResolvedValue(1 as never);

    const response = await GET(
      makeRequest("?page=2&limit=200&type=FUNDING&status=COMPLETED")
    );
    const payload = await response.json();

    expect(response.status).toBe(200);
    expect(payload.transactions).toHaveLength(1);
    expect(payload.limit).toBe(100);
    expect(mockedDb.transaction.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          userId: "user_1",
          type: "FUNDING",
          status: "COMPLETED",
        }),
        skip: 100,
        take: 100,
      })
    );
  });

  it("allows admin filtering by userId", async () => {
    mockedAuth.mockResolvedValue({ user: { id: "admin_1", role: "ADMIN" } } as never);
    mockedDb.transaction.findMany.mockResolvedValue([] as never);
    mockedDb.transaction.count.mockResolvedValue(0 as never);

    const response = await GET(makeRequest("?userId=user_2"));
    expect(response.status).toBe(200);
    expect(mockedDb.transaction.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          userId: "user_2",
        }),
      })
    );
  });
});
