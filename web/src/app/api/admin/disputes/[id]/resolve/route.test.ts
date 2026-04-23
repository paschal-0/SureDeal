import { beforeEach, describe, expect, it, vi } from "vitest";
import type { NextRequest } from "next/server";
import { auth } from "@/lib/auth";
import { resolveDisputeByAdmin } from "@/lib/escrow-engine";
import { writeAdminAuditLog } from "@/lib/audit-log";
import { POST } from "./route";

vi.mock("@/lib/auth", () => ({
  auth: vi.fn(),
}));

vi.mock("@/lib/escrow-engine", () => ({
  resolveDisputeByAdmin: vi.fn(),
}));

vi.mock("@/lib/audit-log", () => ({
  writeAdminAuditLog: vi.fn(),
}));

function makeRequest(body: Record<string, unknown>): NextRequest {
  return new Request("http://localhost/api/admin/disputes/dsp_1/resolve", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  }) as unknown as NextRequest;
}

describe("POST /api/admin/disputes/[id]/resolve", () => {
  const mockedAuth = vi.mocked(auth);
  const mockedResolveDisputeByAdmin = vi.mocked(resolveDisputeByAdmin);
  const mockedWriteAdminAuditLog = vi.mocked(writeAdminAuditLog);

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("returns 401 if unauthenticated", async () => {
    mockedAuth.mockResolvedValue(null);

    const response = await POST(makeRequest({ decision: "RESOLVED_SELLER" }), {
      params: Promise.resolve({ id: "dsp_1" }),
    });

    expect(response.status).toBe(401);
  });

  it("returns 403 if authenticated user is not admin", async () => {
    mockedAuth.mockResolvedValue({
      user: { id: "user_1", role: "BUYER" },
    } as never);

    const response = await POST(makeRequest({ decision: "RESOLVED_SELLER" }), {
      params: Promise.resolve({ id: "dsp_1" }),
    });

    expect(response.status).toBe(403);
  });

  it("returns 400 for invalid decision payload", async () => {
    mockedAuth.mockResolvedValue({
      user: { id: "admin_1", role: "ADMIN" },
    } as never);

    const response = await POST(makeRequest({ decision: "INVALID" }), {
      params: Promise.resolve({ id: "dsp_1" }),
    });

    expect(response.status).toBe(400);
  });

  it("resolves dispute for valid admin request", async () => {
    mockedAuth.mockResolvedValue({
      user: { id: "admin_1", role: "ADMIN" },
    } as never);
    mockedResolveDisputeByAdmin.mockResolvedValue({
      dispute: { id: "dsp_1" },
      payoutInitiated: true,
    } as never);

    const response = await POST(
      makeRequest({
        decision: "RESOLVED_SELLER",
        notes: "Delivery evidence accepted.",
      }),
      {
        params: Promise.resolve({ id: "dsp_1" }),
      }
    );

    const payload = await response.json();

    expect(response.status).toBe(200);
    expect(mockedResolveDisputeByAdmin).toHaveBeenCalledWith({
      disputeId: "dsp_1",
      decision: "RESOLVED_SELLER",
      notes: "Delivery evidence accepted.",
      adminId: "admin_1",
    });
    expect(mockedWriteAdminAuditLog).toHaveBeenCalledTimes(1);
    expect(payload.message).toBe("Dispute resolved");
  });
});
