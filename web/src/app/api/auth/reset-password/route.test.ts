import { beforeEach, describe, expect, it, vi } from "vitest";
import type { NextRequest } from "next/server";
import bcrypt from "bcryptjs";
import { db } from "@/lib/db";
import { consumePasswordResetToken } from "@/lib/auth-tokens";
import { POST } from "./route";

vi.mock("bcryptjs", () => ({
  default: {
    hash: vi.fn(),
  },
}));

vi.mock("@/lib/db", () => ({
  db: {
    user: {
      findUnique: vi.fn(),
      update: vi.fn(),
    },
  },
}));

vi.mock("@/lib/auth-tokens", () => ({
  consumePasswordResetToken: vi.fn(),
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
  return new Request("http://localhost/api/auth/reset-password", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  }) as unknown as NextRequest;
}

describe("POST /api/auth/reset-password", () => {
  const mockedDb = vi.mocked(db, true);
  const mockedConsumePasswordResetToken = vi.mocked(consumePasswordResetToken);
  const mockedHash = vi.mocked(bcrypt.hash);

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("returns 400 for invalid payload", async () => {
    const response = await POST(
      makeRequest({
        email: "invalid",
        token: "short",
        password: "weak",
        confirmPassword: "weak",
      })
    );

    expect(response.status).toBe(400);
  });

  it("returns 400 when reset token is invalid", async () => {
    mockedDb.user.findUnique.mockResolvedValue({ id: "user_1" } as never);
    mockedConsumePasswordResetToken.mockResolvedValue(false);

    const response = await POST(
      makeRequest({
        email: "user@example.com",
        token: "1234567890123456789012345",
        password: "StrongPass1",
        confirmPassword: "StrongPass1",
      })
    );

    expect(response.status).toBe(400);
  });

  it("resets password for valid token", async () => {
    mockedDb.user.findUnique.mockResolvedValue({ id: "user_1" } as never);
    mockedConsumePasswordResetToken.mockResolvedValue(true);
    mockedHash.mockResolvedValue("hashed-pass" as never);

    const response = await POST(
      makeRequest({
        email: "user@example.com",
        token: "1234567890123456789012345",
        password: "StrongPass1",
        confirmPassword: "StrongPass1",
      })
    );

    expect(response.status).toBe(200);
    expect(mockedDb.user.update).toHaveBeenCalledWith({
      where: { id: "user_1" },
      data: { password: "hashed-pass" },
    });
  });
});
