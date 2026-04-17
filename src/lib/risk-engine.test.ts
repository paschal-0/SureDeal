import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  buildRiskBlockedResponse,
  getRiskDecisionHttpStatus,
  runRiskAssessment,
} from "./risk-engine";
import { db } from "./db";
import { writeAdminAuditLog } from "./audit-log";
import { createRiskReviewCase } from "./risk-review";

vi.mock("./db", () => ({
  db: {
    user: { findUnique: vi.fn() },
    adminAuditLog: { findMany: vi.fn(), count: vi.fn() },
    dispute: { count: vi.fn() },
    transaction: { aggregate: vi.fn() },
  },
}));

vi.mock("./audit-log", () => ({
  writeAdminAuditLog: vi.fn(async () => undefined),
}));

vi.mock("./risk-review", () => ({
  createRiskReviewCase: vi.fn(async () => ({ id: "risk_case_1" })),
}));

describe("risk-engine", () => {
  const mockedDb = vi.mocked(db, true);
  const mockedWriteAudit = vi.mocked(writeAdminAuditLog);
  const mockedCreateRiskReviewCase = vi.mocked(createRiskReviewCase);

  beforeEach(() => {
    vi.clearAllMocks();
    mockedDb.user.findUnique.mockResolvedValue({
      id: "user_1",
      createdAt: new Date(Date.now() - 60 * 24 * 60 * 60 * 1000),
      kycStatus: "VERIFIED",
      lastLoginAt: new Date(),
    } as never);
    mockedDb.adminAuditLog.findMany.mockResolvedValue([] as never);
    mockedDb.adminAuditLog.count.mockResolvedValue(0 as never);
    mockedDb.dispute.count.mockResolvedValue(0 as never);
    mockedDb.transaction.aggregate.mockResolvedValue({
      _count: { _all: 0 },
      _sum: { amount: BigInt(0) },
    } as never);
    mockedCreateRiskReviewCase.mockResolvedValue({ id: "risk_case_1" } as never);
  });

  it("returns allow when no risky signals are present", async () => {
    const decision = await runRiskAssessment({
      event: "ESCROW_CREATE",
      actorId: "user_1",
      amountKobo: BigInt(1500000),
      ipAddress: "203.0.113.10",
      userAgent: "Mozilla/5.0",
      source: "test",
    });

    expect(decision.action).toBe("ALLOW");
    expect(decision.triggeredRules.length).toBeGreaterThan(0);
    expect(mockedWriteAudit).toHaveBeenCalled();
  });

  it("escalates to manual review on high-risk stack", async () => {
    mockedDb.user.findUnique.mockResolvedValue({
      id: "user_1",
      createdAt: new Date(Date.now() - 2 * 24 * 60 * 60 * 1000),
      kycStatus: "NONE",
      lastLoginAt: new Date(),
    } as never);
    mockedDb.dispute.count.mockResolvedValue(8 as never);
    mockedDb.adminAuditLog.count.mockResolvedValue(12 as never);
    mockedDb.adminAuditLog.findMany.mockResolvedValue(
      [
        {
          ipAddress: "203.0.113.10",
          createdAt: new Date(Date.now() - 30 * 60 * 1000),
          metadata: { deviceFingerprint: "abc123" },
        },
        {
          ipAddress: "198.51.100.20",
          createdAt: new Date(Date.now() - 20 * 60 * 1000),
          metadata: { deviceFingerprint: "def456" },
        },
        {
          ipAddress: "198.51.100.21",
          createdAt: new Date(Date.now() - 10 * 60 * 1000),
          metadata: { deviceFingerprint: "ghi789" },
        },
      ] as never
    );
    mockedDb.transaction.aggregate.mockResolvedValue({
      _count: { _all: 4 },
      _sum: { amount: BigInt(220_000_000) },
    } as never);

    const decision = await runRiskAssessment({
      event: "PAYOUT_INIT",
      actorId: "user_1",
      subjectUserId: "user_1",
      amountKobo: BigInt(180_000_000),
      ipAddress: "198.51.100.22",
      userAgent: "Different Browser",
      source: "test.high_risk",
    });

    expect(["MANUAL_REVIEW_HOLD", "TEMPORARY_BLOCK"]).toContain(decision.action);
    expect(decision.score).toBeGreaterThanOrEqual(60);
    expect(mockedCreateRiskReviewCase).toHaveBeenCalled();
  });

  it("builds deterministic client payloads", () => {
    const payload = buildRiskBlockedResponse({
      event: "FUNDING_INIT",
      action: "REQUIRE_STEP_UP",
      score: 40,
      triggeredRules: [{ ruleId: "device.new_fingerprint", points: 8, reason: "new device" }],
      summary: "step-up",
      actorId: "user_1",
      subjectUserId: "user_1",
      ipAddress: "203.0.113.1",
      source: "test",
      evaluatedAt: new Date().toISOString(),
    });

    expect(payload.code).toBe("RISK_REQUIRE_STEP_UP");
    expect(getRiskDecisionHttpStatus("REQUIRE_STEP_UP")).toBe(403);
    expect(getRiskDecisionHttpStatus("MANUAL_REVIEW_HOLD")).toBe(423);
  });
});
