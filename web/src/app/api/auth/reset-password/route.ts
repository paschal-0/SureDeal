import { NextRequest, NextResponse } from "next/server";
import bcrypt from "bcryptjs";
import { db } from "@/lib/db";
import { consumePasswordResetToken } from "@/lib/auth-tokens";
import { logger } from "@/lib/logger";
import { consumeRateLimit, getRequestIp } from "@/lib/rate-limit";
import { resetPasswordSchema } from "@/lib/validations";

export async function POST(req: NextRequest) {
  try {
    const ip = getRequestIp(req.headers);
    const ipRateLimit = await consumeRateLimit({
      key: `reset:${ip}`,
      limit: 12,
      windowMs: 15 * 60 * 1000,
    });
    if (!ipRateLimit.allowed) {
      return NextResponse.json(
        { error: "Too many requests. Please try again later." },
        { status: 429 }
      );
    }

    const body = await req.json();
    const validated = resetPasswordSchema.parse(body);
    const email = validated.email.trim().toLowerCase();

    const user = await db.user.findUnique({
      where: { email },
      select: { id: true },
    });
    if (!user) {
      return NextResponse.json({ error: "Invalid reset request" }, { status: 400 });
    }

    const tokenIsValid = await consumePasswordResetToken(email, validated.token);
    if (!tokenIsValid) {
      return NextResponse.json(
        { error: "Reset token is invalid or has expired" },
        { status: 400 }
      );
    }

    const hashedPassword = await bcrypt.hash(validated.password, 12);

    await db.user.update({
      where: { id: user.id },
      data: {
        password: hashedPassword,
      },
    });

    return NextResponse.json(
      { message: "Password reset successful. You can now sign in." },
      { status: 200 }
    );
  } catch (error) {
    if (error instanceof Error && error.name === "ZodError") {
      return NextResponse.json(
        { error: "Validation failed", details: error },
        { status: 400 }
      );
    }

    logger.error("Reset password error", {
      error: error instanceof Error ? error.message : "unknown",
    });
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}

