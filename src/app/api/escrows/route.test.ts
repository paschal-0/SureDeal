import { beforeEach, describe, expect, it, vi } from "vitest";
import type { NextRequest } from "next/server";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { createEscrow } from "@/lib/escrow-engine";
import { POST } from "./route";

vi.mock("@/lib/auth", () => ({
  auth: vi.fn(),
}));

vi.mock("@/lib/db", () => ({
  db: {
    user: {
      findUnique: vi.fn(),
    },
  },
}));

vi.mock("@/lib/escrow-engine", () => ({
  createEscrow: vi.fn(),
  getUserEscrows: vi.fn(),
}));

vi.mock("@/lib/idempotency", () => ({
  runIdempotentJson: vi.fn(async ({ execute }) => {
    const result = await execute();
    return Response.json(result.body, { status: result.status });
  }),
}));

function makePostRequest(body: Record<string, unknown>): NextRequest {
  return new Request("http://localhost/api/escrows", {
    method: "POST",
    headers: {
      "content-type": "application/json",
    },
    body: JSON.stringify(body),
  }) as unknown as NextRequest;
}

const validBody = {
  title: "Laptop Sale",
  amount: 120000,
  currency: "NGN",
  category: "PRODUCT",
  sellerEmail: "seller@example.com",
  inspectionPeriod: 3,
};

describe("POST /api/escrows", () => {
  const mockedAuth = vi.mocked(auth);
  const mockedDb = vi.mocked(db, true);
  const mockedCreateEscrow = vi.mocked(createEscrow);

  beforeEach(() => {
    vi.clearAllMocks();
    delete process.env.KYC_REQUIRED_MIN_AMOUNT_NGN;
  });

  it("returns 401 when user is unauthenticated", async () => {
    mockedAuth.mockResolvedValue(null);

    const response = await POST(makePostRequest(validBody));
    expect(response.status).toBe(401);
  });

  it("returns 403 for high-value escrow when KYC is not verified", async () => {
    process.env.KYC_REQUIRED_MIN_AMOUNT_NGN = "100000";
    mockedAuth.mockResolvedValue({ user: { id: "buyer_1" } } as never);
    mockedDb.user.findUnique.mockResolvedValue({ kycStatus: "PENDING" } as never);

    const response = await POST(makePostRequest(validBody));
    expect(response.status).toBe(403);
  });

  it("creates escrow for high-value transaction when KYC is verified", async () => {
    process.env.KYC_REQUIRED_MIN_AMOUNT_NGN = "100000";
    mockedAuth.mockResolvedValue({ user: { id: "buyer_1" } } as never);
    mockedDb.user.findUnique.mockResolvedValue({ kycStatus: "VERIFIED" } as never);
    mockedCreateEscrow.mockResolvedValue({ id: "esc_1" } as never);

    const response = await POST(makePostRequest(validBody));
    const payload = await response.json();

    expect(response.status).toBe(201);
    expect(payload.escrow.id).toBe("esc_1");
    expect(mockedCreateEscrow).toHaveBeenCalledTimes(1);
  });

  it("creates escrow without KYC check below threshold", async () => {
    process.env.KYC_REQUIRED_MIN_AMOUNT_NGN = "200000";
    mockedAuth.mockResolvedValue({ user: { id: "buyer_1" } } as never);
    mockedCreateEscrow.mockResolvedValue({ id: "esc_low" } as never);

    const response = await POST(
      makePostRequest({
        ...validBody,
        amount: 80000,
      })
    );

    expect(response.status).toBe(201);
    expect(mockedDb.user.findUnique).not.toHaveBeenCalled();
  });
});

