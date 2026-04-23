import { NextRequest, NextResponse } from "next/server";
import bcrypt from "bcryptjs";
import { AccountState } from "@prisma/client";
import { db } from "@/lib/db";
import { decryptNullable } from "@/lib/encryption";
import { logger } from "@/lib/logger";
import { issueMobileSession } from "@/lib/mobile-auth";
import {
  buildRiskBlockedResponse,
  getRiskDecisionHttpStatus,
  isRiskBlockedError,
  runRiskAssessment,
} from "@/lib/risk-engine";
import { consumeRateLimit, getRequestIp } from "@/lib/rate-limit";
import { mobileSignInSchema } from "@/lib/validations";
import { verifyTotpCode } from "@/lib/totp";
import { hasAdminRole } from "@/lib/rbac";

const LOGIN_ATTEMPTS_LIMIT = 10;
const LOGIN_WINDOW_MS = 15 * 60 * 1000;

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const validated = mobileSignInSchema.parse(body);
    const email = validated.email.trim().toLowerCase();
    const ipAddress = getRequestIp(req.headers);
    const userAgent = req.headers.get("user-agent") || undefined;

    const rateLimit = await consumeRateLimit({
      key: `mobile-login:${email}:${ipAddress}`,
      limit: LOGIN_ATTEMPTS_LIMIT,
      windowMs: LOGIN_WINDOW_MS,
    });

    if (!rateLimit.allowed) {
      return NextResponse.json(
        { error: "Too many login attempts. Please try again later." },
        { status: 429 }
      );
    }

    const user = await db.user.findUnique({
      where: { email },
      select: {
        id: true,
        email: true,
        name: true,
        role: true,
        kycStatus: true,
        password: true,
        accountState: true,
        emailVerified: true,
        mfaEnabled: true,
        mfaSecret: true,
      },
    });

    if (!user || !user.password) {
      return NextResponse.json({ error: "Invalid credentials." }, { status: 401 });
    }

    if (hasAdminRole(user.role)) {
      return NextResponse.json(
        { error: "Admin accounts must use the web console." },
        { status: 403 }
      );
    }

    const passwordValid = await bcrypt.compare(validated.password, user.password);
    if (!passwordValid) {
      return NextResponse.json({ error: "Invalid credentials." }, { status: 401 });
    }

    if (user.mfaEnabled) {
      const otp = validated.otp ?? "";
      const mfaSecret = decryptNullable(user.mfaSecret);
      if (!mfaSecret || !verifyTotpCode(mfaSecret, otp)) {
        return NextResponse.json(
          { error: "Invalid or missing OTP." },
          { status: 401 }
        );
      }
    }

    if (user.accountState !== AccountState.ACTIVE) {
      return NextResponse.json(
        { error: "Account is not active. Contact support." },
        { status: 403 }
      );
    }

    if (process.env.ENFORCE_EMAIL_VERIFICATION === "1" && !user.emailVerified) {
      return NextResponse.json(
        { error: "Email verification required before mobile sign-in." },
        { status: 403 }
      );
    }

    const riskDecision = await runRiskAssessment({
      event: "LOGIN_ATTEMPT",
      actorId: user.id,
      ipAddress,
      userAgent,
      source: "mobile.auth.login",
    });

    if (riskDecision.action !== "ALLOW") {
      return NextResponse.json(
        buildRiskBlockedResponse(riskDecision),
        { status: getRiskDecisionHttpStatus(riskDecision.action) }
      );
    }

    await db.user.update({
      where: { id: user.id },
      data: { lastLoginAt: new Date() },
    });

    const tokens = await issueMobileSession(user.id, {
      deviceName: validated.deviceName,
      deviceId: validated.deviceId,
      ipAddress,
      userAgent: userAgent || null,
    });

    return NextResponse.json({
      message: "Mobile sign-in successful.",
      tokenType: "Bearer",
      ...tokens,
      user: {
        id: user.id,
        email: user.email,
        name: user.name,
        role: user.role,
        kycStatus: user.kycStatus,
      },
    });
  } catch (error) {
    if (isRiskBlockedError(error)) {
      return NextResponse.json(error.payload, { status: error.status });
    }

    if (error instanceof Error && error.name === "ZodError") {
      return NextResponse.json(
        { error: "Validation failed", details: error },
        { status: 400 }
      );
    }

    logger.error("Mobile login error", {
      error: error instanceof Error ? error.message : "unknown",
    });
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}

