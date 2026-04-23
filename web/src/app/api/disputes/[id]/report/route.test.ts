import { beforeEach, describe, expect, it, vi } from "vitest";
import type { NextRequest } from "next/server";
import { db } from "@/lib/db";
import { getRequestUser } from "@/lib/request-user";
import { GET } from "./route";

vi.mock("@/lib/db", () => ({
  db: {
    dispute: {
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

function makeRequest(url = "http://localhost/api/disputes/dsp_1/report?format=json") {
  return new Request(url, { method: "GET" }) as unknown as NextRequest;
}

describe("GET /api/disputes/[id]/report", () => {
  const mockedDb = vi.mocked(db, true);
  const mockedUser = vi.mocked(getRequestUser);

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("returns 401 when unauthenticated", async () => {
    mockedUser.mockResolvedValue(null);

    const response = await GET(makeRequest(), {
      params: Promise.resolve({ id: "dsp_1" }),
    });

    expect(response.status).toBe(401);
  });

  it("returns dispute report json for dispute participant", async () => {
    mockedUser.mockResolvedValue({ id: "buyer_1", role: "BUYER", authSource: "mobile" });
    mockedDb.dispute.findUnique.mockResolvedValue({
      id: "dsp_1",
      status: "OPEN",
      reason: "NOT_AS_DESCRIBED",
      adminDecision: null,
      adminNotes: null,
      description: "Item differs",
      openedById: "buyer_1",
      createdAt: new Date("2026-01-01T00:00:00.000Z"),
      updatedAt: new Date("2026-01-01T00:00:00.000Z"),
      resolvedAt: null,
      lastPartyResponseAt: null,
      openedBy: { id: "buyer_1", name: "Buyer", email: "buyer@test.com" },
      assignedAdmin: null,
      escrow: {
        id: "esc_1",
        title: "Escrow",
        amount: BigInt(500000),
        currency: "NGN",
        status: "DISPUTED",
        buyerId: "buyer_1",
        sellerId: "seller_1",
        buyer: { id: "buyer_1", name: "Buyer", email: "buyer@test.com" },
        seller: { id: "seller_1", name: "Seller", email: "seller@test.com" },
      },
      evidence: [],
      visionSummary: null,
    } as never);

    const response = await GET(makeRequest(), {
      params: Promise.resolve({ id: "dsp_1" }),
    });
    const payload = await response.json();

    expect(response.status).toBe(200);
    expect(payload.disputeId).toBe("dsp_1");
    expect(payload.docId).toMatch(/^SD-RES-/);
  });

  it("returns 403 for non-participant", async () => {
    mockedUser.mockResolvedValue({ id: "buyer_2", role: "BUYER", authSource: "mobile" });
    mockedDb.dispute.findUnique.mockResolvedValue({
      id: "dsp_1",
      status: "OPEN",
      reason: "NOT_AS_DESCRIBED",
      adminDecision: null,
      adminNotes: null,
      description: "Item differs",
      openedById: "buyer_1",
      createdAt: new Date("2026-01-01T00:00:00.000Z"),
      updatedAt: new Date("2026-01-01T00:00:00.000Z"),
      resolvedAt: null,
      lastPartyResponseAt: null,
      openedBy: { id: "buyer_1", name: "Buyer", email: "buyer@test.com" },
      assignedAdmin: null,
      escrow: {
        id: "esc_1",
        title: "Escrow",
        amount: BigInt(500000),
        currency: "NGN",
        status: "DISPUTED",
        buyerId: "buyer_1",
        sellerId: "seller_1",
        buyer: { id: "buyer_1", name: "Buyer", email: "buyer@test.com" },
        seller: { id: "seller_1", name: "Seller", email: "seller@test.com" },
      },
      evidence: [],
      visionSummary: null,
    } as never);

    const response = await GET(makeRequest(), {
      params: Promise.resolve({ id: "dsp_1" }),
    });

    expect(response.status).toBe(403);
  });
});
