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
    dispute: {
      findUnique: vi.fn(),
    },
    adminAuditLog: {
      findMany: vi.fn(),
    },
  },
}));

vi.mock("@/lib/logger", () => ({
  logger: {
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    debug: vi.fn(),
  },
}));

function makeGetRequest(url = "http://localhost/api/disputes/dsp_1/evidence/export?format=json") {
  return new Request(url, { method: "GET" }) as unknown as NextRequest;
}

describe("GET /api/disputes/[id]/evidence/export", () => {
  const mockedAuth = vi.mocked(auth);
  const mockedDb = vi.mocked(db, true);

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("returns 401 for unauthenticated requests", async () => {
    mockedAuth.mockResolvedValue(null);
    const response = await GET(makeGetRequest(), {
      params: Promise.resolve({ id: "dsp_1" }),
    });
    expect(response.status).toBe(401);
  });

  it("returns immutable json export for authorized participant", async () => {
    mockedAuth.mockResolvedValue({
      user: { id: "buyer_1", role: "BUYER" },
    } as never);
    mockedDb.dispute.findUnique.mockResolvedValue({
      id: "dsp_1",
      escrowId: "esc_1",
      status: "OPEN",
      reason: "DAMAGED",
      escrow: {
        id: "esc_1",
        title: "Laptop sale",
        status: "DISPUTED",
        buyerId: "buyer_1",
        sellerId: "seller_1",
        stageEvidence: [],
      },
      evidence: [],
      events: [],
    } as never);
    mockedDb.adminAuditLog.findMany.mockResolvedValue([] as never);

    const response = await GET(makeGetRequest(), {
      params: Promise.resolve({ id: "dsp_1" }),
    });
    const payload = await response.json();

    expect(response.status).toBe(200);
    expect(payload.dispute.id).toBe("dsp_1");
    expect(payload.integrity.algorithm).toBe("sha256-chain-v1");
    expect(typeof payload.integrity.rootHash).toBe("string");
  });

  it("rejects unsupported format values", async () => {
    mockedAuth.mockResolvedValue({
      user: { id: "buyer_1", role: "BUYER" },
    } as never);
    const response = await GET(
      makeGetRequest("http://localhost/api/disputes/dsp_1/evidence/export?format=xml"),
      {
        params: Promise.resolve({ id: "dsp_1" }),
      }
    );
    expect(response.status).toBe(400);
  });
});

