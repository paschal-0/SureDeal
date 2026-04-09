import crypto from "crypto";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "./db";
import {
  consumePasswordResetToken,
  issueEmailVerificationOtp,
  issueEmailVerificationToken,
  issuePasswordResetToken,
  verifyEmailOtp,
  verifyEmailToken,
} from "./auth-tokens";

vi.mock("./db", () => ({
  db: {
    verificationToken: {
      deleteMany: vi.fn(),
      create: vi.fn(),
    },
    user: {
      updateMany: vi.fn(),
    },
  },
}));

describe("auth token lifecycle", () => {
  const mockedDb = vi.mocked(db, true);

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("issues email verification token with normalized identifier and hashed storage", async () => {
    vi.spyOn(crypto, "randomBytes").mockReturnValue(Buffer.alloc(32, 1));

    const result = await issueEmailVerificationToken(" USER@Example.COM ");
    const expectedToken = Buffer.alloc(32, 1).toString("hex");
    const identifier = "email_verify:user@example.com";
    const expectedStored = `email_verify:${crypto
      .createHash("sha256")
      .update(`${identifier}:${expectedToken}`)
      .digest("hex")}`;

    expect(result.token).toBe(expectedToken);
    expect(mockedDb.verificationToken.deleteMany).toHaveBeenCalledWith({
      where: { identifier },
    });
    expect(mockedDb.verificationToken.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        identifier,
        token: expectedStored,
      }),
    });
    expect(result.expires.getTime()).toBeGreaterThan(Date.now());
  });

  it("issues 6-digit email verification OTP", async () => {
    vi.spyOn(crypto, "randomInt").mockReturnValue(12345);

    const issued = await issueEmailVerificationOtp(" user@example.com ");

    expect(issued.code).toBe("012345");
    expect(mockedDb.verificationToken.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        identifier: "email_verify_otp:user@example.com",
      }),
    });
  });

  it("returns false when email verification token is invalid/expired", async () => {
    mockedDb.verificationToken.deleteMany.mockResolvedValue({ count: 0 } as never);

    const verified = await verifyEmailToken("user@example.com", "token-1");

    expect(verified).toBe(false);
    expect(mockedDb.user.updateMany).not.toHaveBeenCalled();
  });

  it("marks user verified when OTP is consumed", async () => {
    mockedDb.verificationToken.deleteMany.mockResolvedValue({ count: 1 } as never);
    mockedDb.user.updateMany.mockResolvedValue({ count: 1 } as never);

    const verified = await verifyEmailOtp("user@example.com", "012345");

    expect(verified).toBe(true);
    expect(mockedDb.verificationToken.deleteMany).toHaveBeenCalledWith({
      where: expect.objectContaining({
        identifier: "email_verify_otp:user@example.com",
        token: {
          in: expect.arrayContaining([
            `email_verify_otp:${crypto
              .createHash("sha256")
              .update("email_verify_otp:user@example.com:012345")
              .digest("hex")}`,
            `email_verify_otp:${crypto
              .createHash("sha256")
              .update("012345")
              .digest("hex")}`,
          ]),
        },
      }),
    });
  });

  it("returns false when token is consumed but no user is updated", async () => {
    mockedDb.verificationToken.deleteMany.mockResolvedValue({ count: 1 } as never);
    mockedDb.user.updateMany.mockResolvedValue({ count: 0 } as never);

    const verified = await verifyEmailToken("user@example.com", "token-1");

    expect(verified).toBe(false);
    expect(mockedDb.user.updateMany).toHaveBeenCalledWith({
      where: { email: "user@example.com" },
      data: { emailVerified: expect.any(Date) },
    });
  });

  it("marks user verified when token is consumed and user exists", async () => {
    mockedDb.verificationToken.deleteMany.mockResolvedValue({ count: 1 } as never);
    mockedDb.user.updateMany.mockResolvedValue({ count: 1 } as never);

    const verified = await verifyEmailToken(" USER@example.com ", "token-1");

    expect(verified).toBe(true);
    expect(mockedDb.user.updateMany).toHaveBeenCalledWith({
      where: { email: "user@example.com" },
      data: { emailVerified: expect.any(Date) },
    });
  });

  it("issues password reset token using password_reset prefix", async () => {
    vi.spyOn(crypto, "randomBytes").mockReturnValue(Buffer.alloc(32, 2));

    await issuePasswordResetToken("User@Example.com");

    expect(mockedDb.verificationToken.deleteMany).toHaveBeenCalledWith({
      where: { identifier: "password_reset:user@example.com" },
    });
    expect(mockedDb.verificationToken.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        identifier: "password_reset:user@example.com",
        token: expect.stringMatching(/^password_reset:[a-f0-9]{64}$/),
      }),
    });
  });

  it("consumes password reset token with normalized email key", async () => {
    mockedDb.verificationToken.deleteMany.mockResolvedValue({ count: 1 } as never);

    const consumed = await consumePasswordResetToken(" USER@example.com ", "abc");

    expect(consumed).toBe(true);
    expect(mockedDb.verificationToken.deleteMany).toHaveBeenCalledWith({
      where: expect.objectContaining({
        identifier: "password_reset:user@example.com",
        token: {
          in: expect.arrayContaining([
            `password_reset:${crypto
              .createHash("sha256")
              .update("password_reset:user@example.com:abc")
              .digest("hex")}`,
            `password_reset:${crypto.createHash("sha256").update("abc").digest("hex")}`,
          ]),
        },
      }),
    });
  });
});
