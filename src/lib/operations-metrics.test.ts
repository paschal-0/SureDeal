import { beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "./db";
import { buildOperationsMetricsSnapshot } from "./operations-metrics";

vi.mock("./db", () => ({
  db: {
    escrow: { count: vi.fn() },
    transaction: { count: vi.fn() },
    providerWebhookEvent: { count: vi.fn() },
    dispute: { count: vi.fn(), findMany: vi.fn() },
  },
}));

describe("buildOperationsMetricsSnapshot", () => {
  const mockedDb = vi.mocked(db, true);

  beforeEach(() => {
    vi.clearAllMocks();
    mockedDb.escrow.count
      .mockResolvedValueOnce(3 as never)
      .mockResolvedValueOnce(2 as never)
      .mockResolvedValueOnce(1 as never);
    mockedDb.transaction.count
      .mockResolvedValueOnce(4 as never)
      .mockResolvedValueOnce(1 as never);
    mockedDb.providerWebhookEvent.count
      .mockResolvedValueOnce(2 as never)
      .mockResolvedValueOnce(3 as never);
    mockedDb.dispute.count
      .mockResolvedValueOnce(5 as never)
      .mockResolvedValueOnce(2 as never);
    mockedDb.dispute.findMany
      .mockResolvedValueOnce([
        { openedById: "u_1", metadata: null, riskLevel: "HIGH" },
        { openedById: "u_1", metadata: null, riskLevel: "MEDIUM" },
        { openedById: "u_2", metadata: null, riskLevel: "LOW" },
      ] as never)
      .mockResolvedValueOnce([
        {
          createdAt: new Date("2025-12-30T00:00:00.000Z"),
          resolvedAt: new Date("2025-12-31T00:00:00.000Z"),
          evidenceScore: 80,
          metadata: { decisionMatrix: { override: false } },
        },
      ] as never);
  });

  it("returns an operations snapshot", async () => {
    const snapshot = await buildOperationsMetricsSnapshot(
      new Date("2026-01-01T00:00:00.000Z")
    );

    expect(snapshot.fundedEscrows).toBe(3);
    expect(snapshot.pendingPayouts).toBe(4);
    expect(snapshot.failedWebhookEvents24h).toBe(2);
    expect(snapshot.openDisputes).toBe(5);
    expect(snapshot.disputeQuality30d.resolvedCount).toBe(1);
    expect(snapshot.disputeQuality30d.avgEvidenceScore).toBe(80);
  });
});
