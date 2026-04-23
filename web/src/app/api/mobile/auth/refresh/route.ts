import { NextRequest, NextResponse } from "next/server";
import { logger } from "@/lib/logger";
import { refreshMobileSession } from "@/lib/mobile-auth";
import { consumeRateLimit, getRequestIp } from "@/lib/rate-limit";
import { mobileRefreshSchema } from "@/lib/validations";

const REFRESH_ATTEMPTS_LIMIT = 30;
const REFRESH_WINDOW_MS = 15 * 60 * 1000;

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const validated = mobileRefreshSchema.parse(body);
    const ipAddress = getRequestIp(req.headers);
    const userAgent = req.headers.get("user-agent");

    const rateLimit = await consumeRateLimit({
      key: `mobile-refresh:${ipAddress}`,
      limit: REFRESH_ATTEMPTS_LIMIT,
      windowMs: REFRESH_WINDOW_MS,
    });

    if (!rateLimit.allowed) {
      return NextResponse.json(
        { error: "Too many refresh attempts. Please try again later." },
        { status: 429 }
      );
    }

    const refreshed = await refreshMobileSession(validated.refreshToken, {
      deviceName: validated.deviceName,
      deviceId: validated.deviceId,
      ipAddress,
      userAgent,
    });

    if (!refreshed) {
      return NextResponse.json(
        { error: "Invalid or expired refresh token." },
        { status: 401 }
      );
    }

    return NextResponse.json({
      message: "Session refreshed.",
      tokenType: "Bearer",
      ...refreshed.tokens,
      user: refreshed.user,
    });
  } catch (error) {
    if (error instanceof Error && error.name === "ZodError") {
      return NextResponse.json(
        { error: "Validation failed", details: error },
        { status: 400 }
      );
    }

    logger.error("Mobile refresh error", {
      error: error instanceof Error ? error.message : "unknown",
    });
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}

