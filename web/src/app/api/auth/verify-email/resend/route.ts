import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { issueEmailVerificationOtp } from "@/lib/auth-tokens";
import { logger } from "@/lib/logger";
import { sendEmail } from "@/lib/mailer";
import { consumeRateLimit, getRequestIp } from "@/lib/rate-limit";
import { forgotPasswordSchema } from "@/lib/validations";

export async function POST(req: NextRequest) {
  try {
    const ip = getRequestIp(req.headers);
    const ipRateLimit = await consumeRateLimit({
      key: `verify-email:resend:ip:${ip}`,
      limit: 8,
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

    const emailRateLimit = await consumeRateLimit({
      key: `verify-email:resend:email:${email}`,
      limit: 4,
      windowMs: 15 * 60 * 1000,
    });
    if (!emailRateLimit.allowed) {
      return NextResponse.json(
        { error: "Too many requests. Please try again later." },
        { status: 429 }
      );
    }

    const user = await db.user.findUnique({
      where: { email },
      select: { id: true, emailVerified: true },
    });

    if (user && !user.emailVerified) {
      const issued = await issueEmailVerificationOtp(email);
      const expiryMinutes = Math.max(
        Math.ceil((issued.expires.getTime() - Date.now()) / 60000),
        1
      );

      try {
        await sendEmail({
          to: email,
          subject: "Your SureDeal verification code",
          text: `Your verification code is: ${issued.code}\n\nIt expires in ${expiryMinutes} minutes.`,
          html: `
            <p>Your verification code is:</p>
            <p style="font-size: 24px; font-weight: 700; letter-spacing: 0.2em;">${issued.code}</p>
            <p>This code expires in ${expiryMinutes} minutes.</p>
          `,
        });
      } catch (mailError) {
        logger.warn("Email verification OTP resend failed", {
          userId: user.id,
          email,
          error: mailError instanceof Error ? mailError.message : "unknown",
        });
      }
    }

    return NextResponse.json(
      {
        message:
          "If an unverified account exists for that email, a new verification code has been sent.",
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

    logger.error("Resend verify email OTP error", {
      error: error instanceof Error ? error.message : "unknown",
    });
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}
