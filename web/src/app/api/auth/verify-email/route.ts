import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { verifyEmailOtp } from "@/lib/auth-tokens";
import { claimPendingEscrowInvitesForEmail } from "@/lib/escrow-engine";
import { logger } from "@/lib/logger";
import { consumeRateLimit, getRequestIp } from "@/lib/rate-limit";
import { verifyEmailOtpSchema } from "@/lib/validations";

async function claimEscrowInvitesAfterVerification(userId: string, email: string) {
  try {
    const claimed = await claimPendingEscrowInvitesForEmail({ userId, email });
    return claimed.createdEscrows.length;
  } catch (error) {
    logger.warn("Escrow invite claim after email verification failed", {
      userId,
      email,
      error: error instanceof Error ? error.message : "unknown",
    });
    return 0;
  }
}

export async function POST(req: NextRequest) {
  try {
    const ip = getRequestIp(req.headers);
    const ipRateLimit = await consumeRateLimit({
      key: `verify-email:ip:${ip}`,
      limit: 20,
      windowMs: 15 * 60 * 1000,
    });
    if (!ipRateLimit.allowed) {
      return NextResponse.json(
        { error: "Too many verification attempts. Please try again later." },
        { status: 429 }
      );
    }

    const body = await req.json();
    const validated = verifyEmailOtpSchema.parse(body);
    const email = validated.email.trim().toLowerCase();
    const code = validated.code.trim();

    const user = await db.user.findUnique({
      where: { email },
      select: { id: true, emailVerified: true },
    });

    if (!user) {
      return NextResponse.json(
        { error: "Invalid or expired verification code." },
        { status: 400 }
      );
    }

    if (user.emailVerified) {
      const claimedEscrows = await claimEscrowInvitesAfterVerification(user.id, email);
      return NextResponse.json(
        { message: "Email already verified.", claimedEscrows },
        { status: 200 }
      );
    }

    const verified = await verifyEmailOtp(email, code);
    if (!verified) {
      return NextResponse.json(
        { error: "Invalid or expired verification code." },
        { status: 400 }
      );
    }

    const claimedEscrows = await claimEscrowInvitesAfterVerification(user.id, email);

    return NextResponse.json(
      { message: "Email verified successfully.", claimedEscrows },
      { status: 200 }
    );
  } catch (error) {
    if (error instanceof Error && error.name === "ZodError") {
      return NextResponse.json(
        { error: "Validation failed", details: error },
        { status: 400 }
      );
    }

    logger.error("Verify email OTP error", {
      error: error instanceof Error ? error.message : "unknown",
    });
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}
