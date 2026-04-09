import { beforeEach, describe, expect, it, vi } from "vitest";
import type { NextRequest } from "next/server";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { writeAdminAuditLog } from "@/lib/audit-log";
import { PATCH } from "./route";

vi.mock("@/lib/auth", () => ({
  auth: vi.fn(),
}));

vi.mock("@/lib/db", () => ({
  db: {
    dispute: {
      findUnique: vi.fn(),
      update: vi.fn(),
    },
    user: {
      findUnique: vi.fn(),
    },
  },
}));

vi.mock("@/lib/audit-log", () => ({
  writeAdminAuditLog: vi.fn(),
}));

function makeRequest(body: Record<string, unknown>): NextRequest {
  return new Request("http://localhost/api/admin/disputes/dsp_1/assign", {
    method: "PATCH",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  }) as unknown as NextRequest;
}

describe("PATCH /api/admin/disputes/[id]/assign", () => {
  const mockedAuth = vi.mocked(auth);
  const mockedDb = vi.mocked(db, true);
  const mockedWriteAdminAuditLog = vi.mocked(writeAdminAuditLog);

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("returns 401 when unauthenticated", async () => {
    mockedAuth.mockResolvedValue(null);

    const response = await PATCH(makeRequest({ assigneeId: "admin_1" }), {
      params: Promise.resolve({ id: "dsp_1" }),
    });

    expect(response.status).toBe(401);
  });

  it("returns 403 for non-admin users", async () => {
    mockedAuth.mockResolvedValue({ user: { id: "user_1", role: "BUYER" } } as never);

    const response = await PATCH(makeRequest({ assigneeId: "admin_1" }), {
      params: Promise.resolve({ id: "dsp_1" }),
    });

    expect(response.status).toBe(403);
  });

  it("returns 400 for invalid payload", async () => {
    mockedAuth.mockResolvedValue({ user: { id: "admin_1", role: "ADMIN" } } as never);

    const response = await PATCH(makeRequest({}), {
      params: Promise.resolve({ id: "dsp_1" }),
    });

    expect(response.status).toBe(400);
  });

  it("returns 404 when dispute does not exist", async () => {
    mockedAuth.mockResolvedValue({ user: { id: "admin_1", role: "ADMIN" } } as never);
    mockedDb.dispute.findUnique.mockResolvedValue(null);

    const response = await PATCH(makeRequest({ assigneeId: "admin_1" }), {
      params: Promise.resolve({ id: "dsp_1" }),
    });

    expect(response.status).toBe(404);
  });

  it("returns 400 when assignee is missing or not admin", async () => {
    mockedAuth.mockResolvedValue({ user: { id: "admin_1", role: "ADMIN" } } as never);
    mockedDb.dispute.findUnique.mockResolvedValue({
      id: "dsp_1",
      status: "OPEN",
      assignedAdminId: null,
    } as never);
    mockedDb.user.findUnique.mockResolvedValue({
      id: "user_2",
      role: "BUYER",
    } as never);

    const response = await PATCH(makeRequest({ assigneeId: "user_2" }), {
      params: Promise.resolve({ id: "dsp_1" }),
    });

    expect(response.status).toBe(400);
  });

  it("assigns dispute to admin and writes audit log", async () => {
    mockedAuth.mockResolvedValue({ user: { id: "admin_1", role: "ADMIN" } } as never);
    mockedDb.dispute.findUnique.mockResolvedValue({
      id: "dsp_1",
      status: "UNDER_REVIEW",
      assignedAdminId: null,
    } as never);
    mockedDb.user.findUnique.mockResolvedValue({
      id: "admin_2",
      name: "Ops Admin",
      email: "ops@example.com",
      role: "ADMIN",
    } as never);
    mockedDb.dispute.update.mockResolvedValue({
      id: "dsp_1",
      status: "UNDER_REVIEW",
      assignedAdminId: "admin_2",
      assignedAt: new Date("2026-03-25T12:00:00.000Z"),
      assignedAdmin: {
        id: "admin_2",
        name: "Ops Admin",
        email: "ops@example.com",
      },
    } as never);

    const response = await PATCH(makeRequest({ assigneeId: "admin_2" }), {
      params: Promise.resolve({ id: "dsp_1" }),
    });
    const payload = await response.json();

    expect(response.status).toBe(200);
    expect(mockedDb.dispute.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: "dsp_1" },
        data: expect.objectContaining({
          assignedAdminId: "admin_2",
        }),
      })
    );
    expect(mockedWriteAdminAuditLog).toHaveBeenCalledTimes(1);
    expect(payload.message).toBe("Dispute assignment updated");
  });

  it("unassigns dispute when assigneeId is null", async () => {
    mockedAuth.mockResolvedValue({ user: { id: "admin_1", role: "ADMIN" } } as never);
    mockedDb.dispute.findUnique.mockResolvedValue({
      id: "dsp_1",
      status: "ESCALATED",
      assignedAdminId: "admin_2",
    } as never);
    mockedDb.dispute.update.mockResolvedValue({
      id: "dsp_1",
      status: "ESCALATED",
      assignedAdminId: null,
      assignedAt: null,
      assignedAdmin: null,
    } as never);

    const response = await PATCH(makeRequest({ assigneeId: null }), {
      params: Promise.resolve({ id: "dsp_1" }),
    });
    const payload = await response.json();

    expect(response.status).toBe(200);
    expect(mockedDb.user.findUnique).not.toHaveBeenCalled();
    expect(payload.message).toBe("Dispute unassigned");
  });
});

