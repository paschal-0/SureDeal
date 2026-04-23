import { NextRequest, NextResponse } from "next/server";
import { logger } from "@/lib/logger";
import {
  readBearerToken,
  revokeMobileSessionByAccessToken,
  revokeMobileSessionByRefreshToken,
} from "@/lib/mobile-auth";
import { mobileLogoutSchema } from "@/lib/validations";

async function readBodySafely(req: NextRequest) {
  try {
    return await req.json();
  } catch {
    return {};
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = await readBodySafely(req);
    const validated = mobileLogoutSchema.parse(body);
    const accessToken = readBearerToken(req.headers.get("authorization"));

    if (!validated.refreshToken && !accessToken) {
      return NextResponse.json(
        { error: "Provide refreshToken or Bearer access token." },
        { status: 400 }
      );
    }

    const [refreshRevoked, accessRevoked] = await Promise.all([
      validated.refreshToken
        ? revokeMobileSessionByRefreshToken(validated.refreshToken)
        : Promise.resolve(false),
      accessToken
        ? revokeMobileSessionByAccessToken(accessToken)
        : Promise.resolve(false),
    ]);

    return NextResponse.json({
      message: "Session logout processed.",
      revoked: refreshRevoked || accessRevoked,
    });
  } catch (error) {
    if (error instanceof Error && error.name === "ZodError") {
      return NextResponse.json(
        { error: "Validation failed", details: error },
        { status: 400 }
      );
    }

    logger.error("Mobile logout error", {
      error: error instanceof Error ? error.message : "unknown",
    });
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}

