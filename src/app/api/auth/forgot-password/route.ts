import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { issuePasswordResetToken } from "@/lib/auth-tokens";
import { logger } from "@/lib/logger";
import { sendEmail } from "@/lib/mailer";
import { consumeRateLimit, getRequestIp } from "@/lib/rate-limit";
import { forgotPasswordSchema } from "@/lib/validations";

export async function POST(req: NextRequest) {
  try {
    const ip = getRequestIp(req.headers);
    const ipRateLimit = await consumeRateLimit({
      key: `forgot:${ip}`,
      limit: 10,
      windowMs: 15 * 60 * 1000,
    });
    if (!ipRateLimit.allowed) {
      return NextResponse.json(
        { error: "Too many requests. Please try again later." },
        { status: 429 }
      );
    }

    const body = await req.json();
    const validated = forgotPasswordSchema.parse(body);
    const email = validated.email.trim().toLowerCase();

    const user = await db.user.findUnique({
      where: { email },
      select: { id: true, email: true },
    });

    if (user) {
      const issued = await issuePasswordResetToken(email);
      const appUrl =
        process.env.APP_BASE_URL ||
        process.env.NEXT_PUBLIC_APP_URL ||
        process.env.NEXTAUTH_URL;

      // Avoid host-header derived reset links in production environments.
      if (!appUrl) {
        logger.error("Password reset base URL is not configured; reset email skipped", {
          userId: user.id,
        });
        return NextResponse.json(
          {
            message:
              "If an account exists for that email, a password reset link has been sent.",
          },
          { status: 200 }
        );
      }

      const resetLink = `${appUrl}/auth/reset-password?email=${encodeURIComponent(
        email
      )}&token=${issued.token}`;

      try {
        await sendEmail({
          to: email,
          subject: "Reset your SureDeal password",
          text: `A password reset was requested for your SureDeal account.\n\nReset your password: ${resetLink}\n\nThis link expires in 1 hour.`,
          html: `
            <p>A password reset was requested for your SureDeal account.</p>
            <p><a href="${resetLink}">Reset Password</a></p>
            <p>This link expires in 1 hour.</p>
          `,
        });
      } catch (mailError) {
        logger.warn("Password reset dispatch failed", {
          userId: user.id,
          email,
          error: mailError instanceof Error ? mailError.message : "unknown",
        });
      }
    }

    return NextResponse.json(
      {
        message:
          "If an account exists for that email, a password reset link has been sent.",
      },
      { status: 200 }
    );
  } catch (error) {
    if (error instanceof Error && error.name === "ZodError") {
      return NextResponse.json(
        { error: "Validation failed", details: error },
        { status: 400 }
      );
    }

    logger.error("Forgot password error", {
      error: error instanceof Error ? error.message : "unknown",
    });
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}

