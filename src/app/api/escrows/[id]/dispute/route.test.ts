import { beforeEach, describe, expect, it, vi } from "vitest";
import type { NextRequest } from "next/server";
import { auth } from "@/lib/auth";
import { openDisputeAtomically } from "@/lib/escrow-engine";
import { POST } from "./route";

vi.mock("@/lib/auth", () => ({
  auth: vi.fn(),
}));

vi.mock("@/lib/escrow-engine", () => ({
  openDisputeAtomically: vi.fn(),
}));

function makeRequest(body: Record<string, unknown>): NextRequest {
  return new Request("http://localhost/api/escrows/esc_1/dispute", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  }) as unknown as NextRequest;
}

describe("POST /api/escrows/[id]/dispute", () => {
  const mockedAuth = vi.mocked(auth);
  const mockedOpenDisputeAtomically = vi.mocked(openDisputeAtomically);

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("returns 401 when user is unauthenticated", async () => {
    mockedAuth.mockResolvedValue(null);

    const response = await POST(
      makeRequest({
        reason: "NON_DELIVERY",
        description: "This seller did not deliver after payment confirmation.",
      }),
      { params: Promise.resolve({ id: "esc_1" }) }
    );

    expect(response.status).toBe(401);
  });

  it("returns 403 when user is not part of escrow", async () => {
    mockedAuth.mockResolvedValue({ user: { id: "user_1" } } as never);
    mockedOpenDisputeAtomically.mockRejectedValueOnce(new Error("Forbidden"));

    const response = await POST(
      makeRequest({
        reason: "NON_DELIVERY",
        description: "This seller did not deliver after payment confirmation.",
      }),
      { params: Promise.resolve({ id: "esc_1" }) }
    );

    expect(response.status).toBe(403);
  });

  it("returns 400 when escrow is not disputable", async () => {
    mockedAuth.mockResolvedValue({ user: { id: "buyer_1" } } as never);
    mockedOpenDisputeAtomically.mockRejectedValueOnce(
      new Error("Cannot open a dispute on this escrow in its current state")
    );

    const response = await POST(
      makeRequest({
        reason: "NON_DELIVERY",
        description: "This seller did not deliver after payment confirmation.",
      }),
      { params: Promise.resolve({ id: "esc_1" }) }
    );

    expect(response.status).toBe(400);
  });

  it("returns 409 when open dispute already exists", async () => {
    mockedAuth.mockResolvedValue({ user: { id: "buyer_1" } } as never);
    mockedOpenDisputeAtomically.mockRejectedValueOnce(
      new Error("There is already an open dispute on this escrow")
    );

    const response = await POST(
      makeRequest({
        reason: "NON_DELIVERY",
        description: "This seller did not deliver after payment confirmation.",
      }),
      { params: Promise.resolve({ id: "esc_1" }) }
    );

    expect(response.status).toBe(409);
  });

  it("creates dispute atomically and returns success", async () => {
    mockedAuth.mockResolvedValue({ user: { id: "buyer_1" } } as never);
    mockedOpenDisputeAtomically.mockResolvedValueOnce({ id: "dsp_1" } as never);

    const response = await POST(
      makeRequest({
        reason: "NON_DELIVERY",
        description: "This seller did not deliver after payment confirmation.",
      }),
      { params: Promise.resolve({ id: "esc_1" }) }
    );
    const payload = await response.json();

    expect(response.status).toBe(201);
    expect(payload.message).toBe("Dispute opened");
    expect(mockedOpenDisputeAtomically).toHaveBeenCalledWith({
      escrowId: "esc_1",
      openedById: "buyer_1",
      reason: "NON_DELIVERY",
      description: "This seller did not deliver after payment confirmation.",
    });
  });
});
