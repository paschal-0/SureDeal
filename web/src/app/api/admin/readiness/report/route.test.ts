import { beforeEach, describe, expect, it, vi } from "vitest";
import type { NextRequest } from "next/server";
import { auth } from "@/lib/auth";
import { writeAdminAuditLog } from "@/lib/audit-log";
import { buildLaunchReadinessReport } from "@/lib/readiness";
import { consumeRateLimit } from "@/lib/rate-limit";
import { GET } from "./route";

vi.mock("@/lib/auth", () => ({
  auth: vi.fn(),
}));

vi.mock("@/lib/readiness", () => ({
  buildLaunchReadinessReport: vi.fn(),
}));

vi.mock("@/lib/audit-log", () => ({
  writeAdminAuditLog: vi.fn(),
}));

vi.mock("@/lib/rate-limit", () => ({
  consumeRateLimit: vi.fn(async () => ({
    allowed: true,
    remaining: 59,
    retryAfterMs: 1_000,
    source: "memory",
  })),
  getRequestIp: vi.fn(() => "127.0.0.1"),
}));

function makeRequest(query = "", headers?: Record<string, string>): NextRequest {
  return new Request(`http://localhost/api/admin/readiness/report${query}`, {
    method: "GET",
    headers,
  }) as unknown as NextRequest;
}

describe("GET /api/admin/readiness/report", () => {
  const mockedAuth = vi.mocked(auth);
  const mockedBuildLaunchReadinessReport = vi.mocked(buildLaunchReadinessReport);
  const mockedWriteAdminAuditLog = vi.mocked(writeAdminAuditLog);
  const mockedConsumeRateLimit = vi.mocked(consumeRateLimit);
  const originalReadinessApiKey = process.env.READINESS_API_KEY;

  beforeEach(() => {
    vi.clearAllMocks();
    delete process.env.READINESS_API_KEY;
    mockedConsumeRateLimit.mockResolvedValue({
      allowed: true,
      remaining: 59,
      retryAfterMs: 1_000,
      source: "memory",
    } as never);
    mockedBuildLaunchReadinessReport.mockResolvedValue({
      decision: "CONDITIONAL_GO",
      summary: {
        criticalPassed: 1,
        criticalFailed: 0,
        criticalUnknown: 1,
        highPassed: 1,
        highFailed: 0,
        highUnknown: 1,
        highPassRate: 1,
      },
      metrics: {
        lookbackDays: 30,
        windowStartIso: "2026-01-01T00:00:00.000Z",
        asOfIso: "2026-01-31T00:00:00.000Z",
        totalEscrowsCreated: 10,
        fundedEscrowsCreated: 5,
        settledOrRefundedEscrowsCreated: 4,
        disputedEscrowsCreated: 1,
        activationRate: 0.5,
        fundedToResolutionRate: 0.8,
        disputeRate: 0.2,
        repeatUsageRate60d: 0.3,
        disputeFirstResponseP95Hours: 2,
        disputeResolutionP90Hours: 12,
        openDisputeAgeP95Hours: 10,
        unresolvedWebhookFailuresOlderThan24h: 0,
        staleReceivedWebhookEventsOlderThan15m: 0,
        reconciliationRunsLast24h: 1,
        lifecycleRunsLast24h: 1,
      },
      gates: [],
    } as never);
  });

  afterEach(() => {
    process.env.READINESS_API_KEY = originalReadinessApiKey;
  });

  it("returns 401 for unauthenticated request without key", async () => {
    mockedAuth.mockResolvedValue(null);

    const response = await GET(makeRequest());

    expect(response.status).toBe(401);
  });

  it("returns 403 for non-admin user", async () => {
    mockedAuth.mockResolvedValue({ user: { id: "user_1", role: "BUYER" } } as never);

    const response = await GET(makeRequest());

    expect(response.status).toBe(403);
  });

  it("returns 429 when admin calls are rate limited", async () => {
    mockedAuth.mockResolvedValue({ user: { id: "admin_1", role: "ADMIN" } } as never);
    mockedConsumeRateLimit.mockResolvedValue({
      allowed: false,
      remaining: 0,
      retryAfterMs: 30_000,
      source: "memory",
    } as never);

    const response = await GET(makeRequest());

    expect(response.status).toBe(429);
    expect(mockedBuildLaunchReadinessReport).not.toHaveBeenCalled();
  });

  it("returns readiness report for admin", async () => {
    mockedAuth.mockResolvedValue({ user: { id: "admin_1", role: "ADMIN" } } as never);

    const response = await GET(makeRequest("?lookbackDays=45"));
    const payload = await response.json();

    expect(response.status).toBe(200);
    expect(payload.report.decision).toBe("CONDITIONAL_GO");
    expect(mockedBuildLaunchReadinessReport).toHaveBeenCalledWith({
      lookbackDays: 45,
    });
    expect(mockedWriteAdminAuditLog).toHaveBeenCalledTimes(1);
  });

  it("allows key-authenticated system calls without session", async () => {
    process.env.READINESS_API_KEY = "ready-key";

    const response = await GET(
      makeRequest("", {
        "x-readiness-key": "ready-key",
      })
    );

    expect(response.status).toBe(200);
    expect(mockedAuth).not.toHaveBeenCalled();
    expect(mockedBuildLaunchReadinessReport).toHaveBeenCalledWith({
      lookbackDays: 30,
    });
  });
});
