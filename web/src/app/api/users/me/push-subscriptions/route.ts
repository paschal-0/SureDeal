import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { authenticateMobileAccessToken, readBearerToken } from "@/lib/mobile-auth";
import {
  getExpoPushTokenFromEndpoint,
  isExpoEndpoint,
  toExpoEndpoint,
} from "@/lib/push";
import { consumeRateLimit, getRequestIp } from "@/lib/rate-limit";

const webPushSubscriptionSchema = z.object({
  endpoint: z.string().url().max(2048),
  keys: z.object({
    p256dh: z.string().min(1).max(1024),
    auth: z.string().min(1).max(1024),
  }),
  userAgent: z.string().trim().max(512).optional(),
});

const expoPushSubscriptionSchema = z.object({
  provider: z.literal("expo"),
  expoPushToken: z.string().trim().min(16).max(512),
  deviceId: z.string().trim().max(256).optional(),
  userAgent: z.string().trim().max(512).optional(),
});

const deleteSubscriptionSchema = z.union([
  z.object({
    endpoint: z.string().url().max(2048),
  }),
  z.object({
    provider: z.literal("expo"),
    expoPushToken: z.string().trim().min(16).max(512),
  }),
]);

async function resolveRequestUserId(req: NextRequest) {
  const session = await auth();
  if (session?.user?.id) return session.user.id;

  const accessToken = readBearerToken(req.headers.get("authorization"));
  if (!accessToken) return null;

  const mobileSession = await authenticateMobileAccessToken(accessToken);
  return mobileSession?.user.id ?? null;
}

function normalizePostBody(
  body: unknown,
  fallbackUserAgent: string | null
): {
  endpoint: string;
  p256dh: string;
  auth: string;
  userAgent?: string;
  provider: "web" | "expo";
  expoPushToken?: string;
} {
  const isExpoPayload =
    typeof body === "object" &&
    body !== null &&
    "provider" in body &&
    (body as { provider?: unknown }).provider === "expo";

  if (isExpoPayload) {
    const parsed = expoPushSubscriptionSchema.parse(body);
    const endpoint = toExpoEndpoint(parsed.expoPushToken);
    const authValue = parsed.deviceId ? `expo:${parsed.deviceId}` : "expo-mobile";

    return {
      endpoint,
      p256dh: "expo",
      auth: authValue.slice(0, 1024),
      userAgent: parsed.userAgent || fallbackUserAgent || undefined,
      provider: "expo",
      expoPushToken: parsed.expoPushToken,
    };
  }

  const parsed = webPushSubscriptionSchema.parse(body);
  return {
    endpoint: parsed.endpoint,
    p256dh: parsed.keys.p256dh,
    auth: parsed.keys.auth,
    userAgent: parsed.userAgent || fallbackUserAgent || undefined,
    provider: "web",
  };
}

function normalizeDeleteEndpoint(body: unknown) {
  const parsed = deleteSubscriptionSchema.parse(body);
  if ("endpoint" in parsed) {
    return parsed.endpoint;
  }
  return toExpoEndpoint(parsed.expoPushToken);
}

const DEFAULT_NOTIFICATION_PREFERENCES = {
  inAppEnabled: true,
  emailEnabled: true,
  smsEnabled: false,
  pushEnabled: true,
};

export async function GET(req: NextRequest) {
  try {
    const userId = await resolveRequestUserId(req);
    if (!userId) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const ip = getRequestIp(req.headers);
    const rateLimit = await consumeRateLimit({
      key: `push:get:${userId}:${ip}`,
      limit: 60,
      windowMs: 60 * 1000,
    });
    if (!rateLimit.allowed) {
      return NextResponse.json(
        { error: "Too many requests. Please try again later." },
        {
          status: 429,
          headers: { "retry-after": Math.ceil(rateLimit.retryAfterMs / 1000).toString() },
        }
      );
    }

    const subscriptions = await db.pushSubscription.findMany({
      where: { userId },
      orderBy: { updatedAt: "desc" },
      select: {
        id: true,
        endpoint: true,
        userAgent: true,
        lastSeenAt: true,
        updatedAt: true,
      },
    });

    return NextResponse.json({
      subscriptions: subscriptions.map((subscription) => ({
        ...subscription,
        provider: isExpoEndpoint(subscription.endpoint) ? "expo" : "web",
        expoPushToken: getExpoPushTokenFromEndpoint(subscription.endpoint),
      })),
      count: subscriptions.length,
    });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Internal server error" },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  try {
    const userId = await resolveRequestUserId(req);
    if (!userId) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const ip = getRequestIp(req.headers);
    const rateLimit = await consumeRateLimit({
      key: `push:post:${userId}:${ip}`,
      limit: 30,
      windowMs: 60 * 1000,
    });
    if (!rateLimit.allowed) {
      return NextResponse.json(
        { error: "Too many attempts. Please try again later." },
        {
          status: 429,
          headers: { "retry-after": Math.ceil(rateLimit.retryAfterMs / 1000).toString() },
        }
      );
    }

    const body = await req.json();
    const normalized = normalizePostBody(body, req.headers.get("user-agent"));

    const subscription = await db.pushSubscription.upsert({
      where: {
        endpoint: normalized.endpoint,
      },
      create: {
        userId,
        endpoint: normalized.endpoint,
        p256dh: normalized.p256dh,
        auth: normalized.auth,
        userAgent: normalized.userAgent,
        lastSeenAt: new Date(),
      },
      update: {
        userId,
        p256dh: normalized.p256dh,
        auth: normalized.auth,
        userAgent: normalized.userAgent,
        lastSeenAt: new Date(),
      },
      select: {
        id: true,
        endpoint: true,
        userAgent: true,
        lastSeenAt: true,
        updatedAt: true,
      },
    });

    await db.notificationPreference.upsert({
      where: { userId },
      create: {
        userId,
        ...DEFAULT_NOTIFICATION_PREFERENCES,
      },
      update: {
        pushEnabled: true,
      },
    });

    return NextResponse.json({
      message: "Push subscription saved",
      subscription: {
        ...subscription,
        provider: normalized.provider,
        expoPushToken:
          normalized.provider === "expo"
            ? normalized.expoPushToken
            : getExpoPushTokenFromEndpoint(subscription.endpoint),
      },
    });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json(
        { error: "Validation failed", details: error.flatten() },
        { status: 400 }
      );
    }
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Internal server error" },
      { status: 500 }
    );
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const userId = await resolveRequestUserId(req);
    if (!userId) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const ip = getRequestIp(req.headers);
    const rateLimit = await consumeRateLimit({
      key: `push:delete:${userId}:${ip}`,
      limit: 30,
      windowMs: 60 * 1000,
    });
    if (!rateLimit.allowed) {
      return NextResponse.json(
        { error: "Too many attempts. Please try again later." },
        {
          status: 429,
          headers: { "retry-after": Math.ceil(rateLimit.retryAfterMs / 1000).toString() },
        }
      );
    }

    const body = await req.json();
    const endpoint = normalizeDeleteEndpoint(body);

    const result = await db.pushSubscription.deleteMany({
      where: {
        userId,
        endpoint,
      },
    });

    return NextResponse.json({
      message: "Push subscription removed",
      removed: result.count,
    });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json(
        { error: "Validation failed", details: error.flatten() },
        { status: 400 }
      );
    }
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Internal server error" },
      { status: 500 }
    );
  }
}
