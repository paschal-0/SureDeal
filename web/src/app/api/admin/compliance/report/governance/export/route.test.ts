import { beforeEach, describe, expect, it, vi } from "vitest";
import type { NextRequest } from "next/server";
import { db } from "@/lib/db";
import { getRequestUser } from "@/lib/request-user";
import { GET } from "./route";

vi.mock("@/lib/db", () => ({
  db: {
    adminAuditLog: {
      findMany: vi.fn(),
      count: vi.fn(),
    },
    opsIncident: {
      count: vi.fn(),
    },
  },
}));

vi.mock("@/lib/request-user", () => ({
  getRequestUser: vi.fn(),
}));

vi.mock("@/lib/logger", () => ({
  logger: {
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    debug: vi.fn(),
  },
}));

function makeRequest(url = "http://localhost/api/admin/compliance/report/governance/export?format=json") {
  return new Request(url, { method: "GET" }) as unknown as NextRequest;
}

describe("GET /api/admin/compliance/report/governance/export", () => {
  const mockedDb = vi.mocked(db, true);
  const mockedUser = vi.mocked(getRequestUser);

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("returns 401 when unauthenticated", async () => {
    mockedUser.mockResolvedValue(null);

    const response = await GET(makeRequest());

    expect(response.status).toBe(401);
  });

  it("returns 403 for non-admin", async () => {
    mockedUser.mockResolvedValue({ id: "buyer_1", role: "BUYER", authSource: "mobile" });

    const response = await GET(makeRequest());

    expect(response.status).toBe(403);
  });

  it("returns governance export json for audit admins", async () => {
    mockedUser.mockResolvedValue({
      id: "ops_1",
      role: "OPS_ADMIN",
      email: "ops@example.com",
      authSource: "web",
    });
    mockedDb.adminAuditLog.findMany.mockResolvedValue([
      {
        id: "log_1",
        actorId: "ops_1",
        action: "PERMISSION_ESCALATION",
        targetType: "USER",
        targetId: "user_1",
        ipAddress: "127.0.0.1",
        createdAt: new Date("2026-01-01T00:00:00.000Z"),
        actor: {
          id: "ops_1",
          name: "Ops Admin",
          email: "ops@example.com",
        },
      },
    ] as never);
    mockedDb.adminAuditLog.count.mockResolvedValue(1 as never);
    mockedDb.opsIncident.count.mockResolvedValue(0 as never);

    const response = await GET(makeRequest());
    const payload = await response.json();

    expect(response.status).toBe(200);
    expect(payload.docId).toMatch(/^SD-GOV-/);
    expect(payload.logs.length).toBe(1);
  });
});
