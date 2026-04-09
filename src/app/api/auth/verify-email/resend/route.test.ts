import { beforeEach, describe, expect, it, vi } from "vitest";
import type { NextRequest } from "next/server";
import { db } from "@/lib/db";
import { issueEmailVerificationOtp } from "@/lib/auth-tokens";
import { sendEmail } from "@/lib/mailer";
import { consumeRateLimit } from "@/lib/rate-limit";
import { POST } from "./route";

vi.mock("@/lib/db", () => ({
  db: {
    user: {
      findUnique: vi.fn(),
    },
  },
}));

vi.mock("@/lib/auth-tokens", () => ({
  issueEmailVerificationOtp: vi.fn(),
}));

vi.mock("@/lib/mailer", () => ({
  sendEmail: vi.fn(),
}));

vi.mock("@/lib/rate-limit", () => ({
  consumeRateLimit: vi.fn(),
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

function makeRequest(body: Record<string, unknown>): NextRequest {
  return new Request("http://localhost/api/auth/verify-email/resend", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  }) as unknown as NextRequest;
}

describe("POST /api/auth/verify-email/resend", () => {
  const mockedDb = vi.mocked(db, true);
  const mockedIssueOtp = vi.mocked(issueEmailVerificationOtp);
  const mockedSendEmail = vi.mocked(sendEmail);
  const mockedRateLimit = vi.mocked(consumeRateLimit);

  beforeEach(() => {
    vi.clearAllMocks();
    mockedIssueOtp.mockResolvedValue({
      code: "654321",
      expires: new Date(Date.now() + 10 * 60 * 1000),
    } as never);
    mockedRateLimit.mockResolvedValue({
      allowed: true,
      remaining: 10,
      retryAfterMs: 1000,
      source: "memory",
    });
  });

  it("returns 429 when IP rate-limit blocks request", async () => {
    mockedRateLimit.mockResolvedValueOnce({
      allowed: false,
      remaining: 0,
      retryAfterMs: 1000,
      source: "memory",
    });

    const response = await POST(makeRequest({ email: "user@example.com" }));

    expect(response.status).toBe(429);
    expect(mockedDb.user.findUnique).not.toHaveBeenCalled();
  });

  it("returns 429 when email rate-limit blocks request", async () => {
    mockedRateLimit
      .mockResolvedValueOnce({
        allowed: true,
        remaining: 7,
        retryAfterMs: 1000,
        source: "memory",
      })
      .mockResolvedValueOnce({
        allowed: false,
        remaining: 0,
        retryAfterMs: 1000,
        source: "memory",
      });

    const response = await POST(makeRequest({ email: "user@example.com" }));

    expect(response.status).toBe(429);
  });

  it("returns generic success when account does not exist", async () => {
    mockedDb.user.findUnique.mockResolvedValueOnce(null as never);

    const response = await POST(makeRequest({ email: "user@example.com" }));

    expect(response.status).toBe(200);
    expect(mockedIssueOtp).not.toHaveBeenCalled();
    expect(mockedSendEmail).not.toHaveBeenCalled();
  });

  it("sends OTP when account exists and is not verified", async () => {
    mockedDb.user.findUnique.mockResolvedValueOnce({
      id: "usr_1",
      emailVerified: null,
    } as never);

    const response = await POST(makeRequest({ email: "user@example.com" }));
    const payload = await response.json();

    expect(response.status).toBe(200);
    expect(payload.message).toContain("verification code");
    expect(mockedIssueOtp).toHaveBeenCalledWith("user@example.com");
    expect(mockedSendEmail).toHaveBeenCalled();
  });

  it("does not resend OTP when account is already verified", async () => {
    mockedDb.user.findUnique.mockResolvedValueOnce({
      id: "usr_1",
      emailVerified: new Date(),
    } as never);

    const response = await POST(makeRequest({ email: "user@example.com" }));

    expect(response.status).toBe(200);
    expect(mockedIssueOtp).not.toHaveBeenCalled();
    expect(mockedSendEmail).not.toHaveBeenCalled();
  });
});
