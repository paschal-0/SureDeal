import { beforeEach, describe, expect, it, vi } from "vitest";
import type { NextRequest } from "next/server";
import { auth } from "@/lib/auth";
import { updateDisputeStatusByAdmin } from "@/lib/escrow-engine";
import { writeAdminAuditLog } from "@/lib/audit-log";
import { PATCH } from "./route";

vi.mock("@/lib/auth", () => ({
  auth: vi.fn(),
}));

vi.mock("@/lib/escrow-engine", () => ({
  updateDisputeStatusByAdmin: vi.fn(),
}));

vi.mock("@/lib/audit-log", () => ({
  writeAdminAuditLog: vi.fn(),
}));

function makeRequest(body: Record<string, unknown>): NextRequest {
  return new Request("http://localhost/api/admin/disputes/dsp_1/status", {
    method: "PATCH",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  }) as unknown as NextRequest;
}

describe("PATCH /api/admin/disputes/[id]/status", () => {
  const mockedAuth = vi.mocked(auth);
  const mockedUpdateDisputeStatusByAdmin = vi.mocked(updateDisputeStatusByAdmin);
  const mockedWriteAdminAuditLog = vi.mocked(writeAdminAuditLog);

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("returns 401 when unauthenticated", async () => {
    mockedAuth.mockResolvedValue(null);
    const response = await PATCH(makeRequest({ status: "UNDER_REVIEW" }), {
      params: Promise.resolve({ id: "dsp_1" }),
    });
    expect(response.status).toBe(401);
  });

  it("returns 403 for non-admin users", async () => {
    mockedAuth.mockResolvedValue({
      user: { id: "user_1", role: "BUYER" },
    } as never);
    const response = await PATCH(makeRequest({ status: "UNDER_REVIEW" }), {
      params: Promise.resolve({ id: "dsp_1" }),
    });
    expect(response.status).toBe(403);
  });

  it("returns 400 for invalid payload", async () => {
    mockedAuth.mockResolvedValue({
      user: { id: "admin_1", role: "ADMIN" },
    } as never);
    const response = await PATCH(makeRequest({ status: "INVALID" }), {
      params: Promise.resolve({ id: "dsp_1" }),
    });
    expect(response.status).toBe(400);
  });

  it("updates dispute status and writes audit log", async () => {
    mockedAuth.mockResolvedValue({
      user: { id: "admin_1", role: "ADMIN" },
    } as never);
    mockedUpdateDisputeStatusByAdmin.mockResolvedValue({
      id: "dsp_1",
      status: "EVIDENCE_REQUESTED",
    } as never);

    const response = await PATCH(
      makeRequest({ status: "EVIDENCE_REQUESTED", notes: "Upload proof of delivery" }),
      {
        params: Promise.resolve({ id: "dsp_1" }),
      }
    );
    const payload = await response.json();

    expect(response.status).toBe(200);
    expect(mockedUpdateDisputeStatusByAdmin).toHaveBeenCalledWith({
      disputeId: "dsp_1",
      status: "EVIDENCE_REQUESTED",
      notes: "Upload proof of delivery",
      adminId: "admin_1",
    });
    expect(mockedWriteAdminAuditLog).toHaveBeenCalledTimes(1);
    expect(payload.message).toBe("Dispute status updated");
  });
});

