import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { notificationPreferencesSchema } from "@/lib/validations";
import { logger } from "@/lib/logger";
import { getRequestUser } from "@/lib/request-user";

const DEFAULT_PREFERENCES = {
  inAppEnabled: true,
  emailEnabled: true,
  smsEnabled: false,
  pushEnabled: false,
};

export async function GET(req: NextRequest) {
  try {
    const user = await getRequestUser(req);
    if (!user?.id) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const preferences = await db.notificationPreference.findUnique({
      where: { userId: user.id },
      select: {
        inAppEnabled: true,
        emailEnabled: true,
        smsEnabled: true,
        pushEnabled: true,
        updatedAt: true,
      },
    });

    return NextResponse.json({
      preferences: preferences ?? {
        ...DEFAULT_PREFERENCES,
        updatedAt: null,
      },
    });
  } catch (error) {
    logger.error("Get notification preferences error", {
      error: error instanceof Error ? error.message : "unknown",
    });
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const user = await getRequestUser(req);
    if (!user?.id) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const body = await req.json();
    const validated = notificationPreferencesSchema.parse(body);

    const preferences = await db.notificationPreference.upsert({
      where: { userId: user.id },
      create: {
        userId: user.id,
        inAppEnabled: validated.inAppEnabled ?? DEFAULT_PREFERENCES.inAppEnabled,
        emailEnabled: validated.emailEnabled ?? DEFAULT_PREFERENCES.emailEnabled,
        smsEnabled: validated.smsEnabled ?? DEFAULT_PREFERENCES.smsEnabled,
        pushEnabled: validated.pushEnabled ?? DEFAULT_PREFERENCES.pushEnabled,
      },
      update: {
        ...(typeof validated.inAppEnabled === "boolean"
          ? { inAppEnabled: validated.inAppEnabled }
          : {}),
        ...(typeof validated.emailEnabled === "boolean"
          ? { emailEnabled: validated.emailEnabled }
          : {}),
        ...(typeof validated.smsEnabled === "boolean"
          ? { smsEnabled: validated.smsEnabled }
          : {}),
        ...(typeof validated.pushEnabled === "boolean"
          ? { pushEnabled: validated.pushEnabled }
          : {}),
      },
      select: {
        inAppEnabled: true,
        emailEnabled: true,
        smsEnabled: true,
        pushEnabled: true,
        updatedAt: true,
      },
    });

    return NextResponse.json({
      message: "Notification preferences updated",
      preferences,
    });
  } catch (error) {
    if (error instanceof Error && error.name === "ZodError") {
      return NextResponse.json(
        { error: "Validation failed", details: error },
        { status: 400 }
      );
    }

    logger.error("Update notification preferences error", {
      error: error instanceof Error ? error.message : "unknown",
    });
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}
