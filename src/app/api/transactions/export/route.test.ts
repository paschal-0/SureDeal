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
    },
  },
}));

function makeRequest(query = ""): NextRequest {
  return new Request(`http://localhost/api/transactions/export${query}`, {
    method: "GET",
  }) as unknown as NextRequest;
}

describe("GET /api/transactions/export", () => {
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

  it("returns 400 for invalid from date", async () => {
    mockedAuth.mockResolvedValue({ user: { id: "user_1", role: "BUYER" } } as never);
    const response = await GET(makeRequest("?from=2026-99-99"));
    expect(response.status).toBe(400);
  });

  it("returns 403 when non-admin queries another user", async () => {
    mockedAuth.mockResolvedValue({ user: { id: "user_1", role: "BUYER" } } as never);
    const response = await GET(makeRequest("?userId=user_2"));
    expect(response.status).toBe(403);
  });

  it("returns CSV export payload", async () => {
    mockedAuth.mockResolvedValue({ user: { id: "admin_1", role: "ADMIN" } } as never);
    mockedDb.transaction.findMany.mockResolvedValue([
      {
        id: "txn_1",
        reference: "TXN-REF",
        externalRef: "PSTK-123",
        type: "FUNDING",
        status: "COMPLETED",
        amount: BigInt(250000),
        currency: "NGN",
        userId: "user_1",
        description: "Escrow funding",
        escrowId: "escrow_1",
        createdAt: new Date("2026-03-01T10:00:00.000Z"),
        user: {
          id: "user_1",
          name: "Jane Doe",
          email: "jane@example.com",
        },
        escrow: {
          id: "escrow_1",
          title: "Laptop Purchase",
          status: "FUNDED",
        },
      },
    ] as never);

    const response = await GET(makeRequest("?type=FUNDING&status=COMPLETED"));
    const csv = await response.text();

    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toContain("text/csv");
    expect(csv).toContain("transactionId");
    expect(csv).toContain("txn_1");
    expect(csv).toContain("Laptop Purchase");
  });
});
