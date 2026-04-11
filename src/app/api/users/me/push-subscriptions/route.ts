import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { consumeRateLimit, getRequestIp } from "@/lib/rate-limit";

const pushSubscriptionSchema = z.object({
  endpoint: z.string().url().max(2048),
  keys: z.object({
    p256dh: z.string().min(1).max(1024),
    auth: z.string().min(1).max(1024),
  }),
  userAgent: z.string().trim().max(512).optional(),
});

const deleteSubscriptionSchema = z.object({
  endpoint: z.string().url().max(2048),
});

export async function GET(req: NextRequest) {
  try {
    const session = await auth();
    if (!session?.user?.id) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const ip = getRequestIp(req.headers);
    const rateLimit = await consumeRateLimit({
      key: `push:get:${session.user.id}:${ip}`,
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
      where: { userId: session.user.id },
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
      subscriptions,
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
    const session = await auth();
    if (!session?.user?.id) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const ip = getRequestIp(req.headers);
    const rateLimit = await consumeRateLimit({
      key: `push:post:${session.user.id}:${ip}`,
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
    const parsed = pushSubscriptionSchema.parse(body);

    const subscription = await db.pushSubscription.upsert({
      where: {
        endpoint: parsed.endpoint,
      },
      create: {
        userId: session.user.id,
        endpoint: parsed.endpoint,
        p256dh: parsed.keys.p256dh,
        auth: parsed.keys.auth,
        userAgent: parsed.userAgent || req.headers.get("user-agent") || undefined,
        lastSeenAt: new Date(),
      },
      update: {
        userId: session.user.id,
        p256dh: parsed.keys.p256dh,
        auth: parsed.keys.auth,
        userAgent: parsed.userAgent || req.headers.get("user-agent") || undefined,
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

    return NextResponse.json({
      message: "Push subscription saved",
      subscription,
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
    const session = await auth();
    if (!session?.user?.id) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const ip = getRequestIp(req.headers);
    const rateLimit = await consumeRateLimit({
      key: `push:delete:${session.user.id}:${ip}`,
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
    const parsed = deleteSubscriptionSchema.parse(body);

    const result = await db.pushSubscription.deleteMany({
      where: {
        userId: session.user.id,
        endpoint: parsed.endpoint,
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

