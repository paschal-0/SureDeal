import { beforeEach, describe, expect, it, vi } from "vitest";
import type { NextRequest } from "next/server";
import bcrypt from "bcryptjs";
import { db } from "@/lib/db";
import { issueEmailVerificationOtp } from "@/lib/auth-tokens";
import { claimPendingEscrowInvitesForEmail } from "@/lib/escrow-engine";
import { sendEmail } from "@/lib/mailer";
import { POST } from "./route";

vi.mock("@/lib/db", () => ({
  db: {
    user: {
      findUnique: vi.fn(),
      create: vi.fn(),
    },
  },
}));

vi.mock("@/lib/auth-tokens", () => ({
  issueEmailVerificationOtp: vi.fn(),
}));

vi.mock("@/lib/escrow-engine", () => ({
  claimPendingEscrowInvitesForEmail: vi.fn(async () => ({ createdEscrows: [] })),
}));

vi.mock("@/lib/mailer", () => ({
  sendEmail: vi.fn(),
}));

vi.mock("@/lib/rate-limit", () => ({
  consumeRateLimit: vi.fn(async () => ({
    allowed: true,
    remaining: 7,
    retryAfterMs: 1000,
  })),
  getRequestIp: vi.fn(() => "127.0.0.1"),
}));

vi.mock("@/lib/logger", () => ({
  logger: {
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    debug: vi.fn(),
  },
}));

vi.mock("bcryptjs", () => ({
  default: {
    hash: vi.fn(),
  },
}));

function makeRequest(body: Record<string, unknown>): NextRequest {
  return new Request("http://localhost/api/auth/register", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  }) as unknown as NextRequest;
}

describe("POST /api/auth/register", () => {
  const mockedDb = vi.mocked(db, true);
  const mockedBcrypt = vi.mocked(bcrypt);
  const mockedIssueOtp = vi.mocked(issueEmailVerificationOtp);
  const mockedClaimPendingEscrowInvites = vi.mocked(claimPendingEscrowInvitesForEmail);
  const mockedSendEmail = vi.mocked(sendEmail);

  beforeEach(() => {
    vi.clearAllMocks();
    mockedBcrypt.hash.mockResolvedValue("hashed_pw" as never);
    mockedIssueOtp.mockResolvedValue({
      code: "654321",
      expires: new Date(),
    } as never);
    mockedClaimPendingEscrowInvites.mockResolvedValue({
      createdEscrows: [],
    } as never);
  });

  it("returns 400 on invalid payload", async () => {
    const response = await POST(
      makeRequest({
        name: "A",
        email: "invalid",
        password: "weak",
      })
    );

    expect(response.status).toBe(400);
  });

  it("returns 409 when email already exists", async () => {
    mockedDb.user.findUnique.mockResolvedValueOnce({ id: "user_1" } as never);

    const response = await POST(
      makeRequest({
        name: "Buyer One",
        email: "buyer@example.com",
        phone: "+2348012345678",
        password: "StrongPass1",
      })
    );

    expect(response.status).toBe(409);
    expect(mockedDb.user.create).not.toHaveBeenCalled();
  });

  it("returns 409 when phone already exists", async () => {
    mockedDb.user.findUnique
      .mockResolvedValueOnce(null as never) // email lookup
      .mockResolvedValueOnce({ id: "user_phone" } as never); // phone lookup

    const response = await POST(
      makeRequest({
        name: "Buyer One",
        email: "buyer@example.com",
        phone: "+2348012345678",
        password: "StrongPass1",
      })
    );

    expect(response.status).toBe(409);
    expect(mockedDb.user.create).not.toHaveBeenCalled();
  });

  it("creates account, issues verification OTP and sends email", async () => {
    mockedDb.user.findUnique
      .mockResolvedValueOnce(null as never) // email lookup
      .mockResolvedValueOnce(null as never); // phone lookup
    mockedDb.user.create.mockResolvedValue({
      id: "user_1",
      name: "Buyer One",
      email: "buyer@example.com",
      phone: "+2348012345678",
      role: "BUYER",
      createdAt: new Date(),
    } as never);

    const response = await POST(
      makeRequest({
        name: "Buyer One",
        email: "buyer@example.com",
        phone: "+2348012345678",
        password: "StrongPass1",
      })
    );
    const payload = await response.json();

    expect(response.status).toBe(201);
    expect(payload.verificationRequired).toBe(true);
    expect(payload.verificationChannel).toBe("email_otp");
    expect(mockedBcrypt.hash).toHaveBeenCalledWith("StrongPass1", 12);
    expect(mockedClaimPendingEscrowInvites).toHaveBeenCalledWith({
      userId: "user_1",
      email: "buyer@example.com",
    });
    expect(mockedIssueOtp).toHaveBeenCalledWith("buyer@example.com");
    expect(mockedSendEmail).toHaveBeenCalled();
  });

  it("accepts blank phone field by treating it as undefined", async () => {
    mockedDb.user.findUnique.mockResolvedValueOnce(null as never);
    mockedDb.user.create.mockResolvedValue({
      id: "user_2",
      name: "Buyer Two",
      email: "buyertwo@example.com",
      phone: null,
      role: "BUYER",
      createdAt: new Date(),
    } as never);

    const response = await POST(
      makeRequest({
        name: "Buyer Two",
        email: "buyertwo@example.com",
        phone: "",
        password: "StrongPass1",
      })
    );

    expect(response.status).toBe(201);
    expect(mockedDb.user.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          phone: undefined,
        }),
      })
    );
  });
});
