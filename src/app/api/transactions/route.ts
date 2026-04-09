import { Prisma, TransactionStatus, TransactionType } from "@prisma/client";
import { NextRequest, NextResponse } from "next/server";
import { jsonSafe } from "@/lib/api-response";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { consumeRateLimit, getRequestIp } from "@/lib/rate-limit";
import { hasAdminPermission } from "@/lib/rbac";

const MAX_LIMIT = 100;

function isTransactionType(value: string): value is TransactionType {
  return Object.values(TransactionType).includes(value as TransactionType);
}

function isTransactionStatus(value: string): value is TransactionStatus {
  return Object.values(TransactionStatus).includes(value as TransactionStatus);
}

function parseDateFilter(value: string | null, endOfDay: boolean) {
  if (!value) return undefined;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;

  const parsed = new Date(
    endOfDay ? `${value}T23:59:59.999Z` : `${value}T00:00:00.000Z`
  );
  if (Number.isNaN(parsed.getTime())) return null;
  return parsed;
}

export async function GET(req: NextRequest) {
  try {
    const session = await auth();
    if (!session?.user?.id) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const ip = getRequestIp(req.headers);
    const rateLimit = await consumeRateLimit({
      key: `transactions:get:${session.user.id}:${ip}`,
      limit: 120,
      windowMs: 60 * 1000,
    });
    if (!rateLimit.allowed) {
      return NextResponse.json(
        { error: "Too many requests. Please try again later." },
        {
          status: 429,
          headers: {
            "retry-after": Math.ceil(rateLimit.retryAfterMs / 1000).toString(),
          },
        }
      );
    }

    const { searchParams } = new URL(req.url);
    const page = Math.max(1, Number.parseInt(searchParams.get("page") || "1", 10));
    const rawLimit = Number.parseInt(searchParams.get("limit") || "20", 10);
    const limit = Number.isFinite(rawLimit)
      ? Math.min(Math.max(rawLimit, 1), MAX_LIMIT)
      : 20;
    const rawType = searchParams.get("type");
    const rawStatus = searchParams.get("status");
    const rawFrom = searchParams.get("from");
    const rawTo = searchParams.get("to");
    const escrowId = searchParams.get("escrowId") || undefined;
    const requestedUserId = searchParams.get("userId") || undefined;
    const isAdmin = hasAdminPermission(session.user.role, "TRANSACTION_GLOBAL_READ");

    if (rawType && !isTransactionType(rawType)) {
      return NextResponse.json(
        { error: "Invalid transaction type filter" },
        { status: 400 }
      );
    }

    if (rawStatus && !isTransactionStatus(rawStatus)) {
      return NextResponse.json(
        { error: "Invalid transaction status filter" },
        { status: 400 }
      );
    }

    if (!isAdmin && requestedUserId && requestedUserId !== session.user.id) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const typeFilter: TransactionType | undefined =
      rawType && isTransactionType(rawType) ? rawType : undefined;
    const statusFilter: TransactionStatus | undefined =
      rawStatus && isTransactionStatus(rawStatus) ? rawStatus : undefined;
    const fromDate = parseDateFilter(rawFrom, false);
    const toDate = parseDateFilter(rawTo, true);

    if (rawFrom && !fromDate) {
      return NextResponse.json(
        { error: "Invalid from date. Expected YYYY-MM-DD" },
        { status: 400 }
      );
    }

    if (rawTo && !toDate) {
      return NextResponse.json(
        { error: "Invalid to date. Expected YYYY-MM-DD" },
        { status: 400 }
      );
    }

    if (fromDate && toDate && fromDate > toDate) {
      return NextResponse.json(
        { error: "Invalid date range: from cannot be after to" },
        { status: 400 }
      );
    }

    const where: Prisma.TransactionWhereInput = {
      ...(typeFilter ? { type: typeFilter } : {}),
      ...(statusFilter ? { status: statusFilter } : {}),
      ...(escrowId ? { escrowId } : {}),
      ...(fromDate || toDate
        ? {
            createdAt: {
              ...(fromDate ? { gte: fromDate } : {}),
              ...(toDate ? { lte: toDate } : {}),
            },
          }
        : {}),
      ...(!isAdmin || requestedUserId
        ? { userId: requestedUserId ?? session.user.id }
        : {}),
    };

    const skip = (page - 1) * limit;

    const [transactions, total] = await Promise.all([
      db.transaction.findMany({
        where,
        include: {
          escrow: {
            select: {
              id: true,
              title: true,
              status: true,
            },
          },
          user: {
            select: {
              id: true,
              name: true,
              email: true,
            },
          },
        },
        orderBy: { createdAt: "desc" },
        skip,
        take: limit,
      }),
      db.transaction.count({ where }),
    ]);

    return jsonSafe({
      transactions,
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit),
    });
  } catch (error) {
    console.error("Transactions list error:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

