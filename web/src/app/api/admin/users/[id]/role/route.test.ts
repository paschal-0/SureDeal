import { beforeEach, describe, expect, it, vi } from "vitest";
import type { NextRequest } from "next/server";
import { auth } from "@/lib/auth";
import { writeAdminAuditLog } from "@/lib/audit-log";
import { db } from "@/lib/db";
import { PATCH } from "./route";

vi.mock("@/lib/auth", () => ({
  auth: vi.fn(),
}));

vi.mock("@/lib/audit-log", () => ({
  writeAdminAuditLog: vi.fn(),
}));

vi.mock("@/lib/db", () => ({
  db: {
    $transaction: vi.fn(),
    $queryRaw: vi.fn(),
    user: {
      findUnique: vi.fn(),
      update: vi.fn(),
    },
  },
}));

function makePatchRequest(body: Record<string, unknown>): NextRequest {
  return new Request("http://localhost/api/admin/users/usr_1/role", {
    method: "PATCH",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      notes: "Administrative role change approved.",
      ...body,
    }),
  }) as unknown as NextRequest;
}

describe("PATCH /api/admin/users/[id]/role", () => {
  const mockedAuth = vi.mocked(auth);
  const mockedDb = vi.mocked(db, true);
  const mockedWriteAdminAuditLog = vi.mocked(writeAdminAuditLog);

  beforeEach(() => {
    vi.clearAllMocks();
    mockedDb.$transaction.mockImplementation(async (callback) =>
      callback({
        user: mockedDb.user,
        $queryRaw: mockedDb.$queryRaw,
      } as never)
    );
    mockedDb.$queryRaw.mockResolvedValue([{ id: "super_1" }, { id: "super_2" }] as never);
  });

  it("returns 401 when unauthenticated", async () => {
    mockedAuth.mockResolvedValue(null);

    const response = await PATCH(makePatchRequest({ role: "TRUST_ADMIN" }), {
      params: Promise.resolve({ id: "usr_1" }),
    });

    expect(response.status).toBe(401);
  });

  it("returns 403 when caller lacks role-management permission", async () => {
    mockedAuth.mockResolvedValue({
      user: { id: "ops_1", role: "OPS_ADMIN" },
    } as never);

    const response = await PATCH(makePatchRequest({ role: "TRUST_ADMIN" }), {
      params: Promise.resolve({ id: "usr_1" }),
    });

    expect(response.status).toBe(403);
  });

  it("prevents self role changes", async () => {
    mockedAuth.mockResolvedValue({
      user: { id: "super_1", role: "SUPER_ADMIN" },
    } as never);

    const response = await PATCH(makePatchRequest({ role: "OPS_ADMIN" }), {
      params: Promise.resolve({ id: "super_1" }),
    });

    expect(response.status).toBe(400);
  });

  it("returns 404 when user does not exist", async () => {
    mockedAuth.mockResolvedValue({
      user: { id: "super_1", role: "SUPER_ADMIN" },
    } as never);
    mockedDb.user.findUnique.mockResolvedValue(null);

    const response = await PATCH(makePatchRequest({ role: "TRUST_ADMIN" }), {
      params: Promise.resolve({ id: "usr_1" }),
    });

    expect(response.status).toBe(404);
  });

  it("blocks demoting the last super-tier account", async () => {
    mockedAuth.mockResolvedValue({
      user: { id: "super_2", role: "SUPER_ADMIN" },
    } as never);
    mockedDb.user.findUnique.mockResolvedValue({
      id: "super_1",
      name: "Root Admin",
      email: "root@suredeal.test",
      role: "SUPER_ADMIN",
    } as never);
    mockedDb.$queryRaw.mockResolvedValue([{ id: "super_1" }] as never);

    const response = await PATCH(makePatchRequest({ role: "TRUST_ADMIN" }), {
      params: Promise.resolve({ id: "super_1" }),
    });

    expect(response.status).toBe(400);
  });

  it("updates role and writes audit log", async () => {
    mockedAuth.mockResolvedValue({
      user: { id: "super_1", role: "SUPER_ADMIN" },
    } as never);
    mockedDb.user.findUnique.mockResolvedValue({
      id: "usr_1",
      name: "Jane Doe",
      email: "jane@example.com",
      role: "SELLER",
    } as never);
    mockedDb.user.update.mockResolvedValue({
      id: "usr_1",
      name: "Jane Doe",
      email: "jane@example.com",
      role: "TRUST_ADMIN",
    } as never);

    const response = await PATCH(
      makePatchRequest({ role: "TRUST_ADMIN", notes: "Onboarded to trust desk" }),
      {
        params: Promise.resolve({ id: "usr_1" }),
      }
    );
    const payload = await response.json();

    expect(response.status).toBe(200);
    expect(payload.user.role).toBe("TRUST_ADMIN");
    expect(mockedWriteAdminAuditLog).toHaveBeenCalledTimes(1);
  });
});
