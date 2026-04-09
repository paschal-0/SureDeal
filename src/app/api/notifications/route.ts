import { NextRequest, NextResponse } from "next/server";
import { NotificationType, Prisma } from "@prisma/client";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { consumeRateLimit, getRequestIp } from "@/lib/rate-limit";

const MAX_LIMIT = 50;

export async function GET(req: NextRequest) {
  try {
    const session = await auth();
    if (!session?.user?.id) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const ip = getRequestIp(req.headers);
    const rateLimit = await consumeRateLimit({
      key: `notifications:get:${session.user.id}:${ip}`,
      limit: 120,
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

    const { searchParams } = new URL(req.url);
    const page = Math.max(1, Number.parseInt(searchParams.get("page") || "1", 10));
    const rawLimit = Number.parseInt(searchParams.get("limit") || "20", 10);
    const rawRead = searchParams.get("read");
    const rawType = searchParams.get("type");
    const rawQuery = searchParams.get("q")?.trim();
    const limit = Number.isFinite(rawLimit)
      ? Math.min(Math.max(rawLimit, 1), MAX_LIMIT)
      : 20;
    const readFilter = rawRead === "read" || rawRead === "unread" ? rawRead : "all";
    const typeFilter =
      rawType && Object.values(NotificationType).includes(rawType as NotificationType)
        ? (rawType as NotificationType)
        : undefined;
    const q = rawQuery ? rawQuery.slice(0, 80) : undefined;

    const skip = (page - 1) * limit;
    const where: Prisma.NotificationWhereInput = {
      userId: session.user.id,
      ...(readFilter === "read" ? { read: true } : {}),
      ...(readFilter === "unread" ? { read: false } : {}),
      ...(typeFilter ? { type: typeFilter } : {}),
      ...(q
        ? {
            OR: [
              { title: { contains: q, mode: "insensitive" } },
              { message: { contains: q, mode: "insensitive" } },
            ],
          }
        : {}),
    };

    const [notifications, total, unreadCount] = await Promise.all([
      db.notification.findMany({
        where,
        orderBy: { createdAt: "desc" },
        skip,
        take: limit,
      }),
      db.notification.count({
        where,
      }),
      db.notification.count({
        where: { userId: session.user.id, read: false },
      }),
    ]);

    return NextResponse.json({
      notifications,
      unreadCount,
      total,
      page,
      totalPages: Math.max(1, Math.ceil(total / limit)),
    });
  } catch (error) {
    console.error("Notifications list error:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const session = await auth();
    if (!session?.user?.id) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const ip = getRequestIp(req.headers);
    const rateLimit = await consumeRateLimit({
      key: `notifications:patch:${session.user.id}:${ip}`,
      limit: 40,
      windowMs: 60 * 1000,
    });
    if (!rateLimit.allowed) {
      return NextResponse.json(
        { error: "Too many update attempts. Please try again later." },
        {
          status: 429,
          headers: { "retry-after": Math.ceil(rateLimit.retryAfterMs / 1000).toString() },
        }
      );
    }

    const body = await req.json().catch(() => ({}));
    const markAll = body?.markAll === true;
    const ids = Array.isArray(body?.ids)
      ? body.ids.filter((value: unknown): value is string => typeof value === "string")
      : [];

    if (!markAll && ids.length === 0) {
      return NextResponse.json(
        { error: "Provide ids to mark as read, or set markAll=true." },
        { status: 400 }
      );
    }

    const result = await db.notification.updateMany({
      where: {
        userId: session.user.id,
        read: false,
        ...(markAll ? {} : { id: { in: ids } }),
      },
      data: {
        read: true,
      },
    });

    return NextResponse.json({
      message: "Notifications updated",
      updated: result.count,
    });
  } catch (error) {
    console.error("Notifications update error:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

