import { beforeEach, describe, expect, it, vi } from "vitest";
import type { NextRequest } from "next/server";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { notifyUsers } from "@/lib/notifications";
import { writeAdminAuditLog } from "@/lib/audit-log";
import { PATCH } from "./route";

vi.mock("@/lib/auth", () => ({
  auth: vi.fn(),
}));

vi.mock("@/lib/notifications", () => ({
  notifyUsers: vi.fn(),
}));

vi.mock("@/lib/audit-log", () => ({
  writeAdminAuditLog: vi.fn(),
}));

vi.mock("@/lib/db", () => ({
  db: {
    user: {
      findUnique: vi.fn(),
      update: vi.fn(),
    },
  },
}));

function makePatchRequest(body: Record<string, unknown>): NextRequest {
  return new Request("http://localhost/api/admin/users/usr_1/kyc", {
    method: "PATCH",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  }) as unknown as NextRequest;
}

describe("PATCH /api/admin/users/[id]/kyc", () => {
  const mockedAuth = vi.mocked(auth);
  const mockedDb = vi.mocked(db, true);
  const mockedNotifyUsers = vi.mocked(notifyUsers);
  const mockedWriteAdminAuditLog = vi.mocked(writeAdminAuditLog);

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("returns 401 when unauthenticated", async () => {
    mockedAuth.mockResolvedValue(null);

    const response = await PATCH(makePatchRequest({ kycStatus: "VERIFIED" }), {
      params: Promise.resolve({ id: "usr_1" }),
    });

    expect(response.status).toBe(401);
  });

  it("returns 403 for non-admin users", async () => {
    mockedAuth.mockResolvedValue({ user: { id: "u_1", role: "BUYER" } } as never);

    const response = await PATCH(makePatchRequest({ kycStatus: "VERIFIED" }), {
      params: Promise.resolve({ id: "usr_1" }),
    });

    expect(response.status).toBe(403);
  });

  it("returns 404 when target user does not exist", async () => {
    mockedAuth.mockResolvedValue({ user: { id: "admin_1", role: "ADMIN" } } as never);
    mockedDb.user.findUnique.mockResolvedValue(null);

    const response = await PATCH(makePatchRequest({ kycStatus: "VERIFIED" }), {
      params: Promise.resolve({ id: "usr_1" }),
    });

    expect(response.status).toBe(404);
  });

  it("updates KYC status and emits notification", async () => {
    mockedAuth.mockResolvedValue({ user: { id: "admin_1", role: "ADMIN" } } as never);
    mockedDb.user.findUnique.mockResolvedValue({
      id: "usr_1",
      name: "User One",
      email: "user@example.com",
      kycStatus: "PENDING",
    } as never);
    mockedDb.user.update.mockResolvedValue({
      id: "usr_1",
      name: "User One",
      email: "user@example.com",
      kycStatus: "VERIFIED",
    } as never);

    const response = await PATCH(
      makePatchRequest({ kycStatus: "VERIFIED", notes: "Docs accepted" }),
      {
        params: Promise.resolve({ id: "usr_1" }),
      }
    );

    expect(response.status).toBe(200);
    expect(mockedNotifyUsers).toHaveBeenCalledTimes(1);
    expect(mockedWriteAdminAuditLog).toHaveBeenCalledTimes(1);
  });
});
