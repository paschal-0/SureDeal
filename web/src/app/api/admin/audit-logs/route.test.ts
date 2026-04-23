import { beforeEach, describe, expect, it, vi } from "vitest";
import type { NextRequest } from "next/server";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { GET } from "./route";

vi.mock("@/lib/auth", () => ({
  auth: vi.fn(),
}));

vi.mock("@/lib/db", () => ({
  db: {
    adminAuditLog: {
      findMany: vi.fn(),
      count: vi.fn(),
    },
  },
}));

function makeRequest(query = ""): NextRequest {
  return new Request(`http://localhost/api/admin/audit-logs${query}`, {
    method: "GET",
  }) as unknown as NextRequest;
}

describe("GET /api/admin/audit-logs", () => {
  const mockedAuth = vi.mocked(auth);
  const mockedDb = vi.mocked(db, true);

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("returns 401 when unauthenticated", async () => {
    mockedAuth.mockResolvedValue(null);
    const response = await GET(makeRequest());
    expect(response.status).toBe(401);
  });

  it("returns 403 for non-admin user", async () => {
    mockedAuth.mockResolvedValue({ user: { id: "u_1", role: "BUYER" } } as never);
    const response = await GET(makeRequest());
    expect(response.status).toBe(403);
  });

  it("returns paginated logs for admins", async () => {
    mockedAuth.mockResolvedValue({ user: { id: "admin_1", role: "ADMIN" } } as never);
    mockedDb.adminAuditLog.findMany.mockResolvedValue([
      { id: "log_1", action: "admin.dispute.resolve" },
    ] as never);
    mockedDb.adminAuditLog.count.mockResolvedValue(1 as never);

    const response = await GET(makeRequest("?page=1&limit=10"));
    const payload = await response.json();

    expect(response.status).toBe(200);
    expect(payload.logs).toHaveLength(1);
    expect(payload.total).toBe(1);
  });

  it("applies advanced filters for admins", async () => {
    mockedAuth.mockResolvedValue({ user: { id: "admin_1", role: "ADMIN" } } as never);
    mockedDb.adminAuditLog.findMany.mockResolvedValue([] as never);
    mockedDb.adminAuditLog.count.mockResolvedValue(0 as never);

    const response = await GET(
      makeRequest(
        "?page=2&limit=10&action=admin.dispute.resolve&actorId=u_2&targetType=DISPUTE&q=resolve&from=2026-03-01&to=2026-03-20"
      )
    );

    expect(response.status).toBe(200);
    expect(mockedDb.adminAuditLog.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        skip: 10,
        take: 10,
        where: expect.objectContaining({
          action: "admin.dispute.resolve",
          actorId: "u_2",
          targetType: "DISPUTE",
          OR: expect.any(Array),
          createdAt: expect.objectContaining({
            gte: expect.any(Date),
            lte: expect.any(Date),
          }),
        }),
      })
    );
  });

  it("clamps invalid pagination values", async () => {
    mockedAuth.mockResolvedValue({ user: { id: "admin_1", role: "ADMIN" } } as never);
    mockedDb.adminAuditLog.findMany.mockResolvedValue([] as never);
    mockedDb.adminAuditLog.count.mockResolvedValue(0 as never);

    const response = await GET(makeRequest("?page=-4&limit=999"));

    expect(response.status).toBe(200);
    expect(mockedDb.adminAuditLog.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        skip: 0,
        take: 100,
      })
    );
  });
});
