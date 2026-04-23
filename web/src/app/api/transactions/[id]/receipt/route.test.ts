import { beforeEach, describe, expect, it, vi } from "vitest";
import type { NextRequest } from "next/server";
import { db } from "@/lib/db";
import { getRequestUser } from "@/lib/request-user";
import { GET } from "./route";

vi.mock("@/lib/db", () => ({
  db: {
    transaction: {
      findUnique: vi.fn(),
    },
  },
}));

vi.mock("@/lib/request-user", () => ({
  getRequestUser: vi.fn(),
}));

vi.mock("@/lib/logger", () => ({
  logger: {
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    debug: vi.fn(),
  },
}));

function makeRequest(url = "http://localhost/api/transactions/tx_1/receipt?format=json") {
  return new Request(url, { method: "GET" }) as unknown as NextRequest;
}

describe("GET /api/transactions/[id]/receipt", () => {
  const mockedDb = vi.mocked(db, true);
  const mockedUser = vi.mocked(getRequestUser);

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("returns 401 when unauthenticated", async () => {
    mockedUser.mockResolvedValue(null);

    const response = await GET(makeRequest(), {
      params: Promise.resolve({ id: "tx_1" }),
    });

    expect(response.status).toBe(401);
  });

  it("returns transaction receipt json for actor", async () => {
    mockedUser.mockResolvedValue({ id: "buyer_1", role: "BUYER", authSource: "mobile" });
    mockedDb.transaction.findUnique.mockResolvedValue({
      id: "tx_1",
      userId: "buyer_1",
      reference: "REF001",
      externalRef: "EXT001",
      type: "FUNDING",
      status: "COMPLETED",
      amount: BigInt(500000),
      currency: "NGN",
      description: "Funding",
      createdAt: new Date("2026-01-01T00:00:00.000Z"),
      updatedAt: new Date("2026-01-01T00:00:00.000Z"),
      user: { id: "buyer_1", name: "Buyer", email: "buyer@test.com" },
      escrow: {
        id: "esc_1",
        title: "Escrow",
        status: "FUNDED",
        buyerId: "buyer_1",
        sellerId: "seller_1",
        buyer: { id: "buyer_1", name: "Buyer", email: "buyer@test.com" },
        seller: { id: "seller_1", name: "Seller", email: "seller@test.com" },
      },
    } as never);

    const response = await GET(makeRequest(), {
      params: Promise.resolve({ id: "tx_1" }),
    });
    const payload = await response.json();

    expect(response.status).toBe(200);
    expect(payload.transactionId).toBe("tx_1");
    expect(payload.docId).toMatch(/^SD-RCP-/);
  });

  it("returns 403 for non-party viewer", async () => {
    mockedUser.mockResolvedValue({ id: "buyer_2", role: "BUYER", authSource: "mobile" });
    mockedDb.transaction.findUnique.mockResolvedValue({
      id: "tx_1",
      userId: "buyer_1",
      reference: "REF001",
      externalRef: null,
      type: "FUNDING",
      status: "COMPLETED",
      amount: BigInt(500000),
      currency: "NGN",
      description: null,
      createdAt: new Date("2026-01-01T00:00:00.000Z"),
      updatedAt: new Date("2026-01-01T00:00:00.000Z"),
      user: { id: "buyer_1", name: "Buyer", email: "buyer@test.com" },
      escrow: {
        id: "esc_1",
        title: "Escrow",
        status: "FUNDED",
        buyerId: "buyer_1",
        sellerId: "seller_1",
        buyer: { id: "buyer_1", name: "Buyer", email: "buyer@test.com" },
        seller: { id: "seller_1", name: "Seller", email: "seller@test.com" },
      },
    } as never);

    const response = await GET(makeRequest(), {
      params: Promise.resolve({ id: "tx_1" }),
    });

    expect(response.status).toBe(403);
  });
});
