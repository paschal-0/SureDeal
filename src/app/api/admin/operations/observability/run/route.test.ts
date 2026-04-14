import { beforeEach, describe, expect, it, vi } from "vitest";
import type { NextRequest } from "next/server";
import { auth } from "@/lib/auth";
import { runOperationalObservabilitySweep } from "@/lib/observability";
import { writeAdminAuditLog } from "@/lib/audit-log";
import { POST } from "./route";

vi.mock("@/lib/auth", () => ({
  auth: vi.fn(),
}));

vi.mock("@/lib/observability", () => ({
  runOperationalObservabilitySweep: vi.fn(),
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
  return new Request("http://localhost/api/admin/operations/observability/run", {
    method: "POST",
    headers: requestHeaders,
    body: JSON.stringify(body),
  }) as unknown as NextRequest;
}

describe("POST /api/admin/operations/observability/run", () => {
  const mockedAuth = vi.mocked(auth);
  const mockedSweep = vi.mocked(runOperationalObservabilitySweep);
  const mockedAudit = vi.mocked(writeAdminAuditLog);

  beforeEach(() => {
    vi.clearAllMocks();
    mockedSweep.mockResolvedValue({
      asOfIso: new Date().toISOString(),
      failedWebhooks1h: 0,
      stuckEscrowsAwaitingPayment: 0,
      stuckEscrowsFunded: 0,
      delayedPayouts: 0,
      sseStreamErrors15m: 0,
      slaBreaches24h: 0,
      triggeredAlerts: [],
    } as never);
  });

  it("returns 401 for unauthenticated users", async () => {
    mockedAuth.mockResolvedValue(null);
    const response = await POST(makeRequest());
    expect(response.status).toBe(401);
  });

  it("runs for authorized admin", async () => {
    mockedAuth.mockResolvedValue({
      user: { id: "admin_1", role: "OPS_ADMIN" },
    } as never);
    const response = await POST(makeRequest());
    expect(response.status).toBe(200);
    expect(mockedSweep).toHaveBeenCalledTimes(1);
    expect(mockedAudit).toHaveBeenCalledTimes(1);
  });
});

