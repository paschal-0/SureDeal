import { beforeEach, describe, expect, it, vi } from "vitest";
import type { NextRequest } from "next/server";
import { auth } from "@/lib/auth";
import { writeAdminAuditLog } from "@/lib/audit-log";
import { runFinancialReconciliation } from "@/lib/reconciliation";
import { POST } from "./route";

vi.mock("@/lib/auth", () => ({
  auth: vi.fn(),
}));

vi.mock("@/lib/reconciliation", () => ({
  runFinancialReconciliation: vi.fn(),
}));

vi.mock("@/lib/audit-log", () => ({
  writeAdminAuditLog: vi.fn(),
}));

function makeRequest(
  body: Record<string, unknown> = {},
  headers?: Record<string, string>
): NextRequest {
  const requestHeaders = new Headers({ "content-type": "application/json" });
  for (const [key, value] of Object.entries(headers || {})) {
    requestHeaders.set(key, value);
  }

  return new Request("http://localhost/api/admin/reconciliation/run", {
    method: "POST",
    headers: requestHeaders,
    body: JSON.stringify(body),
  }) as unknown as NextRequest;
}

describe("POST /api/admin/reconciliation/run", () => {
  const mockedAuth = vi.mocked(auth);
  const mockedRunFinancialReconciliation = vi.mocked(runFinancialReconciliation);
  const mockedWriteAdminAuditLog = vi.mocked(writeAdminAuditLog);

  beforeEach(() => {
    vi.clearAllMocks();
    delete process.env.RECONCILIATION_API_KEY;
  });

  it("returns 401 for unauthenticated request when cron key is not used", async () => {
    mockedAuth.mockResolvedValue(null);

    const response = await POST(makeRequest());

    expect(response.status).toBe(401);
  });

  it("returns 403 for non-admin user", async () => {
    mockedAuth.mockResolvedValue({
      user: { id: "user_1", role: "BUYER" },
    } as never);

    const response = await POST(makeRequest());

    expect(response.status).toBe(403);
  });

  it("runs reconciliation for admin user", async () => {
    mockedAuth.mockResolvedValue({
      user: { id: "admin_1", role: "ADMIN" },
    } as never);

    mockedRunFinancialReconciliation.mockResolvedValue({
      funding: { checked: 1, confirmed: 1 },
      payouts: { checked: 0, settled: 0, failed: 0 },
      refunds: { checked: 0, completed: 0, failed: 0 },
      errors: [],
    });

    const response = await POST(makeRequest({ limit: 10 }));
    const payload = await response.json();

    expect(response.status).toBe(200);
    expect(mockedRunFinancialReconciliation).toHaveBeenCalledWith({ limit: 10 });
    expect(mockedWriteAdminAuditLog).toHaveBeenCalledTimes(1);
    expect(payload.message).toBe("Reconciliation completed");
  });

  it("allows cron key authentication without user session", async () => {
    process.env.RECONCILIATION_API_KEY = "secret-key";

    mockedRunFinancialReconciliation.mockResolvedValue({
      funding: { checked: 0, confirmed: 0 },
      payouts: { checked: 0, settled: 0, failed: 0 },
      refunds: { checked: 0, completed: 0, failed: 0 },
      errors: [],
    });

    const response = await POST(
      makeRequest(
        {},
        {
          "x-reconciliation-key": "secret-key",
        }
      )
    );

    expect(response.status).toBe(200);
    expect(mockedAuth).not.toHaveBeenCalled();
    expect(mockedWriteAdminAuditLog).toHaveBeenCalledTimes(1);
  });
});
