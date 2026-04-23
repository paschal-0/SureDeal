import { beforeEach, describe, expect, it, vi } from "vitest";
import type { NextRequest } from "next/server";
import { auth } from "@/lib/auth";
import { writeAdminAuditLog } from "@/lib/audit-log";
import { runEscrowLifecycleAutomation } from "@/lib/lifecycle";
import { runOperationalObservabilitySweep } from "@/lib/observability";
import { runDailyFinancialReconciliation } from "@/lib/reconciliation";
import { POST } from "./route";

vi.mock("@/lib/auth", () => ({
  auth: vi.fn(),
}));

vi.mock("@/lib/lifecycle", () => ({
  runEscrowLifecycleAutomation: vi.fn(),
}));

vi.mock("@/lib/reconciliation", () => ({
  runDailyFinancialReconciliation: vi.fn(),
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

  return new Request("http://localhost/api/admin/lifecycle/run", {
    method: "POST",
    headers: requestHeaders,
    body: JSON.stringify(body),
  }) as unknown as NextRequest;
}

describe("POST /api/admin/lifecycle/run", () => {
  const mockedAuth = vi.mocked(auth);
  const mockedRunEscrowLifecycleAutomation = vi.mocked(runEscrowLifecycleAutomation);
  const mockedRunOperationalObservabilitySweep = vi.mocked(runOperationalObservabilitySweep);
  const mockedRunDailyFinancialReconciliation = vi.mocked(runDailyFinancialReconciliation);
  const mockedWriteAdminAuditLog = vi.mocked(writeAdminAuditLog);

  beforeEach(() => {
    vi.clearAllMocks();
    delete process.env.LIFECYCLE_API_KEY;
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

  it("runs lifecycle automation for admin user", async () => {
    mockedAuth.mockResolvedValue({
      user: { id: "admin_1", role: "ADMIN" },
    } as never);

    mockedRunEscrowLifecycleAutomation.mockResolvedValue({
      expired: { checked: 2, transitioned: 2 },
      autoReleased: { checked: 1, transitionedToCompleted: 1, payoutInitiated: 1 },
      disputes: { checked: 0, escalated: 0, evidenceDeadlineBreaches: 0, remindersSent: 0 },
      payoutQueue: { checked: 0, completed: 0, retried: 0, deadLettered: 0 },
      vision: { checked: 0, completed: 0, failed: 0, touchedDisputes: 0 },
      errors: [],
    });
    mockedRunDailyFinancialReconciliation.mockResolvedValue({
      ran: true,
      dayId: "2026-04-13",
      providerBalanceSource: "paystack",
      summary: {
        funding: { checked: 0, confirmed: 0 },
        payouts: { checked: 0, settled: 0, failed: 0 },
        refunds: { checked: 0, completed: 0, failed: 0 },
        queue: { checked: 0, completed: 0, retried: 0, deadLettered: 0 },
        ledger: { escrowsChecked: 0, escrowLiabilityTotalKobo: "0" },
        controls: {
          providerAvailableBalanceKobo: "0",
          platformExpectedBalanceKobo: "0",
          varianceKobo: "0",
          payoutFreezeActivated: false,
        },
        errors: [],
      },
    } as never);

    const response = await POST(makeRequest({ limit: 25 }));
    const payload = await response.json();

    expect(response.status).toBe(200);
    expect(mockedRunEscrowLifecycleAutomation).toHaveBeenCalledWith({ limit: 25 });
    expect(mockedRunDailyFinancialReconciliation).not.toHaveBeenCalled();
    expect(mockedWriteAdminAuditLog).toHaveBeenCalledTimes(1);
    expect(payload.message).toBe("Lifecycle automation run completed");
  });

  it("passes dispute escalation override when provided", async () => {
    mockedAuth.mockResolvedValue({
      user: { id: "admin_1", role: "ADMIN" },
    } as never);

    mockedRunEscrowLifecycleAutomation.mockResolvedValue({
      expired: { checked: 0, transitioned: 0 },
      autoReleased: { checked: 0, transitionedToCompleted: 0, payoutInitiated: 0 },
      disputes: { checked: 0, escalated: 0, evidenceDeadlineBreaches: 0, remindersSent: 0 },
      payoutQueue: { checked: 0, completed: 0, retried: 0, deadLettered: 0 },
      vision: { checked: 0, completed: 0, failed: 0, touchedDisputes: 0 },
      errors: [],
    } as never);

    const response = await POST(
      makeRequest({ limit: 5, disputeEscalationDays: 7 })
    );

    expect(response.status).toBe(200);
    expect(mockedRunEscrowLifecycleAutomation).toHaveBeenCalledWith({
      limit: 5,
      disputeEscalationDays: 7,
    });
  });

  it("allows cron key authentication without session", async () => {
    process.env.LIFECYCLE_API_KEY = "lifecycle-key";

    mockedRunEscrowLifecycleAutomation.mockResolvedValue({
      expired: { checked: 0, transitioned: 0 },
      autoReleased: { checked: 0, transitionedToCompleted: 0, payoutInitiated: 0 },
      disputes: { checked: 0, escalated: 0, evidenceDeadlineBreaches: 0, remindersSent: 0 },
      payoutQueue: { checked: 0, completed: 0, retried: 0, deadLettered: 0 },
      vision: { checked: 0, completed: 0, failed: 0, touchedDisputes: 0 },
      errors: [],
    });
    mockedRunDailyFinancialReconciliation.mockResolvedValue({
      ran: false,
      dayId: "2026-04-13",
      reason: "already_ran",
      summary: null,
    } as never);

    const response = await POST(
      makeRequest({}, { "x-lifecycle-key": "lifecycle-key" })
    );

    expect(response.status).toBe(200);
    expect(mockedAuth).not.toHaveBeenCalled();
    expect(mockedRunDailyFinancialReconciliation).toHaveBeenCalledTimes(1);
    expect(mockedWriteAdminAuditLog).toHaveBeenCalledTimes(1);
  });
});
