import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "./db";
import { sendOpsAlert } from "./ops-alert";
import {
  buildOperationalObservabilitySnapshot,
  runOperationalObservabilitySweep,
} from "./observability";

vi.mock("./db", () => ({
  db: {
    providerWebhookEvent: { count: vi.fn() },
    escrow: { count: vi.fn() },
    transaction: { count: vi.fn() },
    adminAuditLog: { count: vi.fn(), findFirst: vi.fn(), create: vi.fn() },
    disputeEvent: { count: vi.fn() },
  },
}));

vi.mock("./ops-alert", () => ({
  sendOpsAlert: vi.fn(async () => undefined),
}));

vi.mock("./ops-incidents", () => ({
  recordOpsIncidentAlert: vi.fn(async () => ({ id: "incident_1" })),
}));

describe("observability", () => {
  const mockedDb = vi.mocked(db, true);
  const mockedSendOpsAlert = vi.mocked(sendOpsAlert);
  const originalThreshold = process.env.OPS_ALERT_FAILED_WEBHOOK_THRESHOLD;

  beforeEach(() => {
    vi.clearAllMocks();
    mockedDb.providerWebhookEvent.count.mockResolvedValue(2 as never);
    mockedDb.escrow.count
      .mockResolvedValueOnce(1 as never)
      .mockResolvedValueOnce(1 as never);
    mockedDb.transaction.count.mockResolvedValue(1 as never);
    mockedDb.adminAuditLog.count.mockResolvedValue(0 as never);
    mockedDb.disputeEvent.count.mockResolvedValue(0 as never);
    mockedDb.adminAuditLog.findFirst.mockResolvedValue(null as never);
    mockedDb.adminAuditLog.create.mockResolvedValue({ id: "log_1" } as never);
    process.env.OPS_ALERT_FAILED_WEBHOOK_THRESHOLD = "1";
  });

  afterEach(() => {
    process.env.OPS_ALERT_FAILED_WEBHOOK_THRESHOLD = originalThreshold;
  });

  it("builds operational observability snapshot", async () => {
    const snapshot = await buildOperationalObservabilitySnapshot(
      new Date("2026-04-13T00:00:00.000Z")
    );
    expect(snapshot.failedWebhooks1h).toBe(2);
    expect(snapshot.stuckEscrowsAwaitingPayment).toBe(1);
    expect(snapshot.stuckEscrowsFunded).toBe(1);
  });

  it("dispatches alerts when thresholds are breached", async () => {
    const snapshot = await runOperationalObservabilitySweep({
      source: "manual",
      now: new Date("2026-04-13T00:00:00.000Z"),
    });
    expect(snapshot.triggeredAlerts.length).toBeGreaterThan(0);
    expect(mockedSendOpsAlert).toHaveBeenCalled();
    expect(mockedDb.adminAuditLog.create).toHaveBeenCalled();
  });
});
