import { beforeEach, describe, expect, it, vi } from "vitest";
import type { NextRequest } from "next/server";
import { auth } from "@/lib/auth";
import { issueEmailVerificationOtp } from "@/lib/auth-tokens";
import { writeAdminAuditLog } from "@/lib/audit-log";
import { db } from "@/lib/db";
import { sendEmail } from "@/lib/mailer";
import { consumeRateLimit, getRequestIp } from "@/lib/rate-limit";
import { POST } from "./route";

vi.mock("@/lib/auth", () => ({
  auth: vi.fn(),
}));

vi.mock("@/lib/auth-tokens", () => ({
  issueEmailVerificationOtp: vi.fn(),
}));

vi.mock("@/lib/audit-log", () => ({
  writeAdminAuditLog: vi.fn(),
}));

vi.mock("@/lib/mailer", () => ({
  sendEmail: vi.fn(),
}));

vi.mock("@/lib/rate-limit", () => ({
  consumeRateLimit: vi.fn(),
  getRequestIp: vi.fn(),
}));

vi.mock("@/lib/logger", () => ({
  logger: {
    error: vi.fn(),
    warn: vi.fn(),
  },
}));

vi.mock("@/lib/db", () => ({
  db: {
    $transaction: vi.fn(),
    adminInvitation: {
      findUnique: vi.fn(),
      update: vi.fn(),
      updateMany: vi.fn(),
    },
    user: {
      findUnique: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
    },
  },
}));

function makePostRequest(body: Record<string, unknown>): NextRequest {
  return new Request("http://localhost/api/admin/invitations/accept", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  }) as unknown as NextRequest;
}

describe("POST /api/admin/invitations/accept", () => {
  const mockedAuth = vi.mocked(auth);
  const mockedDb = vi.mocked(db, true);
  const mockedConsumeRateLimit = vi.mocked(consumeRateLimit);
  const mockedGetRequestIp = vi.mocked(getRequestIp);
  const mockedAuditLog = vi.mocked(writeAdminAuditLog);
  const mockedIssueEmailVerificationOtp = vi.mocked(issueEmailVerificationOtp);
  const mockedSendEmail = vi.mocked(sendEmail);

  beforeEach(() => {
    vi.clearAllMocks();
    mockedGetRequestIp.mockReturnValue("203.0.113.20");
    mockedConsumeRateLimit.mockResolvedValue({
      allowed: true,
      remaining: 10,
      retryAfterMs: 1_000,
      source: "memory",
    } as never);

    mockedDb.$transaction.mockImplementation(async (callback) =>
      callback({
        adminInvitation: mockedDb.adminInvitation,
        user: mockedDb.user,
      } as never)
    );

    mockedIssueEmailVerificationOtp.mockResolvedValue({
      code: "123456",
      expires: new Date(Date.now() + 10 * 60 * 1000),
    } as never);
    mockedSendEmail.mockResolvedValue(undefined as never);
  });

  it("returns 429 when IP rate limit is exceeded", async () => {
    mockedConsumeRateLimit.mockResolvedValueOnce({
      allowed: false,
      remaining: 0,
      retryAfterMs: 45_000,
      source: "memory",
    } as never);

    const response = await POST(makePostRequest({ token: "a".repeat(32) }));

    expect(response.status).toBe(429);
    expect(mockedDb.$transaction).not.toHaveBeenCalled();
  });

  it("blocks accepting with an existing unverified account", async () => {
    mockedAuth.mockResolvedValue({
      user: { id: "session_user_1", email: "invitee@example.com", role: "BUYER" },
    } as never);

    mockedDb.adminInvitation.findUnique.mockResolvedValueOnce({
      id: "inv_1",
      inviteeEmail: "invitee@example.com",
      targetRole: "OPS_ADMIN",
      status: "PENDING",
      expiresAt: new Date(Date.now() + 60 * 60 * 1000),
      updatedAt: new Date(),
    } as never);

    mockedDb.user.findUnique.mockImplementation(async (args: { where: { email?: string; id?: string } }) => {
      if (args.where.email) {
        return {
          id: "user_1",
          email: "invitee@example.com",
          accountState: "ACTIVE",
          role: "BUYER",
          emailVerified: null,
        } as never;
      }
      if (args.where.id) {
        return {
          id: "session_user_1",
          email: "invitee@example.com",
        } as never;
      }
      return null as never;
    });

    const response = await POST(makePostRequest({ token: "b".repeat(32) }));
    const payload = await response.json();

    expect(response.status).toBe(409);
    expect(payload.code).toBe("EMAIL_NOT_VERIFIED");
    expect(mockedDb.adminInvitation.updateMany).not.toHaveBeenCalled();
    expect(mockedAuditLog).not.toHaveBeenCalled();
  });

  it("returns 409 when invitation claim loses a race", async () => {
    mockedAuth.mockResolvedValue({
      user: { id: "session_user_1", email: "invitee@example.com", role: "BUYER" },
    } as never);

    mockedDb.adminInvitation.findUnique.mockResolvedValueOnce({
      id: "inv_1",
      inviteeEmail: "invitee@example.com",
      targetRole: "TRUST_ADMIN",
      status: "PENDING",
      expiresAt: new Date(Date.now() + 60 * 60 * 1000),
      updatedAt: new Date(),
    } as never);
    mockedDb.adminInvitation.updateMany.mockResolvedValue({ count: 0 } as never);

    mockedDb.user.findUnique.mockImplementation(async (args: { where: { email?: string; id?: string } }) => {
      if (args.where.email) {
        return {
          id: "user_1",
          email: "invitee@example.com",
          accountState: "ACTIVE",
          role: "BUYER",
          emailVerified: new Date(),
        } as never;
      }
      if (args.where.id) {
        return {
          id: "session_user_1",
          email: "invitee@example.com",
        } as never;
      }
      return null as never;
    });
    mockedDb.user.update.mockResolvedValue({
      id: "user_1",
      email: "invitee@example.com",
      role: "TRUST_ADMIN",
    } as never);

    const response = await POST(makePostRequest({ token: "c".repeat(32) }));
    const payload = await response.json();

    expect(response.status).toBe(409);
    expect(payload.code).toBe("INVITATION_CONFLICT");
    expect(mockedAuditLog).not.toHaveBeenCalled();
  });

  it("accepts invitation for an existing verified account", async () => {
    mockedAuth.mockResolvedValue({
      user: { id: "session_user_1", email: "invitee@example.com", role: "BUYER" },
    } as never);

    mockedDb.adminInvitation.findUnique
      .mockResolvedValueOnce({
        id: "inv_1",
        inviteeEmail: "invitee@example.com",
        targetRole: "OPS_ADMIN",
        status: "PENDING",
        expiresAt: new Date(Date.now() + 60 * 60 * 1000),
        updatedAt: new Date(),
      } as never)
      .mockResolvedValueOnce({
        id: "inv_1",
        inviteeEmail: "invitee@example.com",
        targetRole: "OPS_ADMIN",
        status: "ACCEPTED",
        acceptedAt: new Date(),
        acceptedById: "user_1",
      } as never);

    mockedDb.adminInvitation.updateMany.mockResolvedValue({ count: 1 } as never);

    mockedDb.user.findUnique.mockImplementation(async (args: { where: { email?: string; id?: string } }) => {
      if (args.where.email) {
        return {
          id: "user_1",
          email: "invitee@example.com",
          accountState: "ACTIVE",
          role: "BUYER",
          emailVerified: new Date(),
        } as never;
      }
      if (args.where.id) {
        return {
          id: "session_user_1",
          email: "invitee@example.com",
        } as never;
      }
      return null as never;
    });
    mockedDb.user.update.mockResolvedValue({
      id: "user_1",
      email: "invitee@example.com",
      role: "OPS_ADMIN",
      accountState: "ACTIVE",
    } as never);

    const response = await POST(makePostRequest({ token: "d".repeat(32) }));
    const payload = await response.json();

    expect(response.status).toBe(200);
    expect(payload.acceptanceType).toBe("existing");
    expect(payload.verificationRequired).toBe(false);
    expect(mockedAuditLog).toHaveBeenCalledTimes(1);
    expect(mockedIssueEmailVerificationOtp).not.toHaveBeenCalled();
  });
});

