import { beforeEach, describe, expect, it, vi } from "vitest";
import type { NextRequest } from "next/server";
import { auth } from "@/lib/auth";
import { writeAdminAuditLog } from "@/lib/audit-log";
import { runOperationalObservabilitySweep } from "@/lib/observability";
import { runFinancialReconciliation } from "@/lib/reconciliation";
import { POST } from "./route";

vi.mock("@/lib/auth", () => ({
  auth: vi.fn(),
}));

vi.mock("@/lib/reconciliation", () => ({
  runFinancialReconciliation: vi.fn(),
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

  return new Request("http://localhost/api/admin/reconciliation/run", {
    method: "POST",
    headers: requestHeaders,
    body: JSON.stringify(body),
  }) as unknown as NextRequest;
}

describe("POST /api/admin/reconciliation/run", () => {
  const mockedAuth = vi.mocked(auth);
  const mockedRunOperationalObservabilitySweep = vi.mocked(runOperationalObservabilitySweep);
  const mockedRunFinancialReconciliation = vi.mocked(runFinancialReconciliation);
  const mockedWriteAdminAuditLog = vi.mocked(writeAdminAuditLog);

  beforeEach(() => {
    vi.clearAllMocks();
    delete process.env.RECONCILIATION_API_KEY;
    mockedRunOperationalObservabilitySweep.mockResolvedValue({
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
      queue: { checked: 0, completed: 0, retried: 0, deadLettered: 0 },
      ledger: { escrowsChecked: 0, escrowLiabilityTotalKobo: "0" },
      controls: {
        providerAvailableBalanceKobo: null,
        platformExpectedBalanceKobo: "0",
        varianceKobo: null,
        payoutFreezeActivated: false,
      },
      errors: [],
    });

    const response = await POST(makeRequest({ limit: 10 }));
    const payload = await response.json();

    expect(response.status).toBe(200);
    expect(mockedRunFinancialReconciliation).toHaveBeenCalledWith({
      limit: 10,
      providerAvailableBalanceKobo: undefined,
      bankAvailableBalanceKobo: undefined,
      freezeThresholdKobo: undefined,
    });
    expect(mockedWriteAdminAuditLog).toHaveBeenCalledTimes(1);
    expect(payload.message).toBe("Reconciliation completed");
  });

  it("allows cron key authentication without user session", async () => {
    process.env.RECONCILIATION_API_KEY = "secret-key";

    mockedRunFinancialReconciliation.mockResolvedValue({
      funding: { checked: 0, confirmed: 0 },
      payouts: { checked: 0, settled: 0, failed: 0 },
      refunds: { checked: 0, completed: 0, failed: 0 },
      queue: { checked: 0, completed: 0, retried: 0, deadLettered: 0 },
      ledger: { escrowsChecked: 0, escrowLiabilityTotalKobo: "0" },
      controls: {
        providerAvailableBalanceKobo: null,
        platformExpectedBalanceKobo: "0",
        varianceKobo: null,
        payoutFreezeActivated: false,
      },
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

  it("forwards provider balance and freeze threshold overrides", async () => {
    mockedAuth.mockResolvedValue({
      user: { id: "admin_1", role: "ADMIN" },
    } as never);
    mockedRunFinancialReconciliation.mockResolvedValue({
      funding: { checked: 0, confirmed: 0 },
      payouts: { checked: 0, settled: 0, failed: 0 },
      refunds: { checked: 0, completed: 0, failed: 0 },
      queue: { checked: 0, completed: 0, retried: 0, deadLettered: 0 },
      ledger: { escrowsChecked: 0, escrowLiabilityTotalKobo: "0" },
      controls: {
        providerAvailableBalanceKobo: "100",
        platformExpectedBalanceKobo: "100",
        varianceKobo: "0",
        payoutFreezeActivated: false,
      },
      errors: [],
    } as never);

    const response = await POST(
      makeRequest({
        providerAvailableBalanceKobo: "100",
        freezeThresholdKobo: "10",
      })
    );

    expect(response.status).toBe(200);
    expect(mockedRunFinancialReconciliation).toHaveBeenCalledWith({
      limit: 50,
      providerAvailableBalanceKobo: "100",
      bankAvailableBalanceKobo: undefined,
      freezeThresholdKobo: "10",
    });
  });

  it("forwards optional bank balance override", async () => {
    mockedAuth.mockResolvedValue({
      user: { id: "admin_1", role: "ADMIN" },
    } as never);
    mockedRunFinancialReconciliation.mockResolvedValue({
      funding: { checked: 0, confirmed: 0 },
      payouts: { checked: 0, settled: 0, failed: 0 },
      refunds: { checked: 0, completed: 0, failed: 0 },
      queue: { checked: 0, completed: 0, retried: 0, deadLettered: 0 },
      ledger: { escrowsChecked: 0, escrowLiabilityTotalKobo: "0" },
      controls: {
        providerAvailableBalanceKobo: "100",
        bankAvailableBalanceKobo: "95",
        platformExpectedBalanceKobo: "100",
        varianceKobo: "0",
        bankVarianceKobo: "-5",
        payoutFreezeActivated: false,
      },
      errors: [],
    } as never);

    const response = await POST(
      makeRequest({
        providerAvailableBalanceKobo: "100",
        bankAvailableBalanceKobo: "95",
      })
    );

    expect(response.status).toBe(200);
    expect(mockedRunFinancialReconciliation).toHaveBeenCalledWith({
      limit: 50,
      providerAvailableBalanceKobo: "100",
      bankAvailableBalanceKobo: "95",
      freezeThresholdKobo: undefined,
    });
  });
});
