import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { NextRequest } from "next/server";
import { db } from "@/lib/db";
import { issuePasswordResetToken } from "@/lib/auth-tokens";
import { sendEmail } from "@/lib/mailer";
import { POST } from "./route";

vi.mock("@/lib/db", () => ({
  db: {
    user: {
      findUnique: vi.fn(),
    },
  },
}));

vi.mock("@/lib/auth-tokens", () => ({
  issuePasswordResetToken: vi.fn(),
}));

vi.mock("@/lib/mailer", () => ({
  sendEmail: vi.fn(),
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
  return new Request("http://localhost/api/auth/forgot-password", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  }) as unknown as NextRequest;
}

describe("POST /api/auth/forgot-password", () => {
  const mockedDb = vi.mocked(db, true);
  const mockedIssuePasswordResetToken = vi.mocked(issuePasswordResetToken);
  const mockedSendEmail = vi.mocked(sendEmail);
  const originalAppBaseUrl = process.env.APP_BASE_URL;
  const originalPublicAppUrl = process.env.NEXT_PUBLIC_APP_URL;
  const originalNextAuthUrl = process.env.NEXTAUTH_URL;

  beforeEach(() => {
    vi.clearAllMocks();
    process.env.APP_BASE_URL = "http://localhost:3000";
  });

  afterEach(() => {
    process.env.APP_BASE_URL = originalAppBaseUrl;
    process.env.NEXT_PUBLIC_APP_URL = originalPublicAppUrl;
    process.env.NEXTAUTH_URL = originalNextAuthUrl;
  });

  it("returns 400 for invalid payload", async () => {
    const response = await POST(makeRequest({ email: "invalid" }));
    expect(response.status).toBe(400);
  });

  it("returns generic success when account does not exist", async () => {
    mockedDb.user.findUnique.mockResolvedValue(null);

    const response = await POST(makeRequest({ email: "ghost@example.com" }));
    const payload = await response.json();

    expect(response.status).toBe(200);
    expect(payload.message).toContain("If an account exists");
    expect(mockedIssuePasswordResetToken).not.toHaveBeenCalled();
  });

  it("issues token and sends email when account exists", async () => {
    mockedDb.user.findUnique.mockResolvedValue({
      id: "user_1",
      email: "user@example.com",
    } as never);
    mockedIssuePasswordResetToken.mockResolvedValue({
      token: "token_123",
      expires: new Date(),
    } as never);

    const response = await POST(makeRequest({ email: "user@example.com" }));

    expect(response.status).toBe(200);
    expect(mockedIssuePasswordResetToken).toHaveBeenCalledWith("user@example.com");
    expect(mockedSendEmail).toHaveBeenCalled();
  });

  it("skips email dispatch when reset base URL is not configured", async () => {
    delete process.env.APP_BASE_URL;
    delete process.env.NEXT_PUBLIC_APP_URL;
    delete process.env.NEXTAUTH_URL;
    mockedDb.user.findUnique.mockResolvedValue({
      id: "user_1",
      email: "user@example.com",
    } as never);
    mockedIssuePasswordResetToken.mockResolvedValue({
      token: "token_123",
      expires: new Date(),
    } as never);

    const response = await POST(makeRequest({ email: "user@example.com" }));
    const payload = await response.json();

    expect(response.status).toBe(200);
    expect(payload.message).toContain("If an account exists");
    expect(mockedSendEmail).not.toHaveBeenCalled();
  });
});
