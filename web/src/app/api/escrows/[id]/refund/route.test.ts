import { beforeEach, describe, expect, it, vi } from "vitest";
import type { NextRequest } from "next/server";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { initiateEscrowRefund } from "@/lib/escrow-engine";
import { POST } from "./route";

vi.mock("@/lib/auth", () => ({
  auth: vi.fn(),
}));

vi.mock("@/lib/db", () => ({
  db: {
    escrow: {
      findUnique: vi.fn(),
    },
  },
}));

vi.mock("@/lib/escrow-engine", () => ({
  initiateEscrowRefund: vi.fn(),
}));

function makeRequest(): NextRequest {
  return new Request("http://localhost/api/escrows/esc_1/refund", {
    method: "POST",
  }) as unknown as NextRequest;
}

describe("POST /api/escrows/[id]/refund", () => {
  const mockedAuth = vi.mocked(auth);
  const mockedDb = vi.mocked(db, true);
  const mockedInitiateEscrowRefund = vi.mocked(initiateEscrowRefund);

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("returns 401 when unauthenticated", async () => {
    mockedAuth.mockResolvedValue(null);

    const response = await POST(makeRequest(), {
      params: Promise.resolve({ id: "esc_1" }),
    });
    expect(response.status).toBe(401);
  });

  it("returns 404 when escrow is not found", async () => {
    mockedAuth.mockResolvedValue({ user: { id: "buyer_1", role: "BUYER" } } as never);
    mockedDb.escrow.findUnique.mockResolvedValue(null as never);

    const response = await POST(makeRequest(), {
      params: Promise.resolve({ id: "esc_1" }),
    });
    expect(response.status).toBe(404);
  });

  it("returns 403 when user is not buyer/admin", async () => {
    mockedAuth.mockResolvedValue({ user: { id: "seller_1", role: "SELLER" } } as never);
    mockedDb.escrow.findUnique.mockResolvedValue({
      id: "esc_1",
      buyerId: "buyer_1",
    } as never);

    const response = await POST(makeRequest(), {
      params: Promise.resolve({ id: "esc_1" }),
    });
    expect(response.status).toBe(403);
  });

  it("triggers refund for buyer", async () => {
    mockedAuth.mockResolvedValue({ user: { id: "buyer_1", role: "BUYER" } } as never);
    mockedDb.escrow.findUnique.mockResolvedValue({
      id: "esc_1",
      buyerId: "buyer_1",
    } as never);
    mockedInitiateEscrowRefund.mockResolvedValue({
      initiated: true,
      refunded: false,
    } as never);

    const response = await POST(makeRequest(), {
      params: Promise.resolve({ id: "esc_1" }),
    });
    const payload = await response.json();

    expect(response.status).toBe(200);
    expect(payload.message).toBe("Refund initiated");
    expect(mockedInitiateEscrowRefund).toHaveBeenCalledWith({
      escrowId: "esc_1",
      initiatedById: "buyer_1",
      reason: "Manual refund trigger",
    });
  });
});
