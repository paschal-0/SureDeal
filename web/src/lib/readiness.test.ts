import { beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "./db";
import { buildLaunchReadinessReport } from "./readiness";

vi.mock("./db", () => ({
  db: {
    escrow: {
      count: vi.fn(),
      findMany: vi.fn(),
    },
    dispute: {
      findMany: vi.fn(),
    },
    providerWebhookEvent: {
      count: vi.fn(),
    },
    adminAuditLog: {
      count: vi.fn(),
      findMany: vi.fn(),
    },
  },
}));

describe("buildLaunchReadinessReport", () => {
  const mockedDb = vi.mocked(db, true);
  const originalLegal = process.env.LAUNCH_LEGAL_APPROVED;
  const originalEconomics = process.env.LAUNCH_UNIT_ECONOMICS_POSITIVE;
  const originalDrills = process.env.LAUNCH_INCIDENT_DRILLS_COMPLETED;

  beforeEach(() => {
    vi.clearAllMocks();
    process.env.LAUNCH_LEGAL_APPROVED = "1";
    process.env.LAUNCH_UNIT_ECONOMICS_POSITIVE = "1";
    process.env.LAUNCH_INCIDENT_DRILLS_COMPLETED = "2";
  });

  afterEach(() => {
    process.env.LAUNCH_LEGAL_APPROVED = originalLegal;
    process.env.LAUNCH_UNIT_ECONOMICS_POSITIVE = originalEconomics;
    process.env.LAUNCH_INCIDENT_DRILLS_COMPLETED = originalDrills;
  });

  it("returns GO when critical gates pass and high pass rate >= 70%", async () => {
    mockedDb.escrow.count
      .mockResolvedValueOnce(100 as never)
      .mockResolvedValueOnce(70 as never)
      .mockResolvedValueOnce(60 as never);

    mockedDb.dispute.findMany
      .mockResolvedValueOnce([{ escrowId: "esc_1" }, { escrowId: "esc_2" }] as never)
      .mockResolvedValueOnce(
        [
          {
            id: "dsp_1",
            createdAt: new Date("2026-01-01T00:00:00.000Z"),
            resolvedAt: new Date("2026-01-01T03:00:00.000Z"),
          },
        ] as never
      )
      .mockResolvedValueOnce(
        [{ createdAt: new Date("2026-01-01T00:00:00.000Z") }] as never
      );

    mockedDb.escrow.findMany.mockResolvedValue(
      [
        { buyerId: "buyer_1", sellerId: "seller_1" },
        { buyerId: "buyer_1", sellerId: "seller_2" },
      ] as never
    );

    mockedDb.providerWebhookEvent.count
      .mockResolvedValueOnce(0 as never)
      .mockResolvedValueOnce(0 as never);

    mockedDb.adminAuditLog.count
      .mockResolvedValueOnce(2 as never)
      .mockResolvedValueOnce(2 as never);
    mockedDb.adminAuditLog.findMany.mockResolvedValueOnce(
      [{ targetId: "dsp_1", createdAt: new Date("2026-01-01T01:00:00.000Z") }] as never
    );

    const report = await buildLaunchReadinessReport({
      lookbackDays: 30,
      now: new Date("2026-01-02T00:00:00.000Z"),
    });

    expect(report.decision).toBe("GO");
    expect(report.metrics.activationRate).toBeCloseTo(0.7);
    expect(report.metrics.disputeRate).toBeCloseTo(2 / 70);
  });

  it("returns NO_GO when critical gate fails", async () => {
    process.env.LAUNCH_LEGAL_APPROVED = "0";

    mockedDb.escrow.count
      .mockResolvedValueOnce(10 as never)
      .mockResolvedValueOnce(5 as never)
      .mockResolvedValueOnce(4 as never);
    mockedDb.dispute.findMany
      .mockResolvedValueOnce([] as never)
      .mockResolvedValueOnce([] as never)
      .mockResolvedValueOnce([] as never);
    mockedDb.escrow.findMany.mockResolvedValue([] as never);
    mockedDb.providerWebhookEvent.count
      .mockResolvedValueOnce(1 as never)
      .mockResolvedValueOnce(0 as never);
    mockedDb.adminAuditLog.count
      .mockResolvedValueOnce(0 as never)
      .mockResolvedValueOnce(0 as never);
    mockedDb.adminAuditLog.findMany.mockResolvedValueOnce([] as never);

    const report = await buildLaunchReadinessReport({
      now: new Date("2026-01-02T00:00:00.000Z"),
    });

    expect(report.decision).toBe("NO_GO");
    expect(report.summary.criticalFailed).toBeGreaterThan(0);
  });

  it("returns CONDITIONAL_GO when critical is pass but unknown remains", async () => {
    delete process.env.LAUNCH_UNIT_ECONOMICS_POSITIVE;

    mockedDb.escrow.count
      .mockResolvedValueOnce(0 as never)
      .mockResolvedValueOnce(0 as never)
      .mockResolvedValueOnce(0 as never);
    mockedDb.dispute.findMany
      .mockResolvedValueOnce([] as never)
      .mockResolvedValueOnce([] as never)
      .mockResolvedValueOnce([] as never);
    mockedDb.escrow.findMany.mockResolvedValue([] as never);
    mockedDb.providerWebhookEvent.count
      .mockResolvedValueOnce(0 as never)
      .mockResolvedValueOnce(0 as never);
    mockedDb.adminAuditLog.count
      .mockResolvedValueOnce(1 as never)
      .mockResolvedValueOnce(1 as never);
    mockedDb.adminAuditLog.findMany.mockResolvedValueOnce([] as never);

    const report = await buildLaunchReadinessReport({
      now: new Date("2026-01-02T00:00:00.000Z"),
    });

    expect(report.decision).toBe("CONDITIONAL_GO");
    expect(report.summary.criticalUnknown).toBeGreaterThan(0);
  });
});
