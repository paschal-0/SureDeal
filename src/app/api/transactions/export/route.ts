import { Prisma, TransactionStatus, TransactionType } from "@prisma/client";
import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { consumeRateLimit, getRequestIp } from "@/lib/rate-limit";
import { hasAdminPermission } from "@/lib/rbac";

const MAX_EXPORT_LIMIT = 5000;
const DEFAULT_EXPORT_LIMIT = 1000;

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

function csvCell(value: unknown) {
  const raw = value == null ? "" : String(value);
  return `"${raw.replaceAll('"', '""')}"`;
}

export async function GET(req: NextRequest) {
  try {
    const session = await auth();
    if (!session?.user?.id) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const ip = getRequestIp(req.headers);
    const rateLimit = await consumeRateLimit({
      key: `transactions:export:${session.user.id}:${ip}`,
      limit: 30,
      windowMs: 60 * 1000,
    });
    if (!rateLimit.allowed) {
      return NextResponse.json(
        { error: "Too many export requests. Please try again later." },
        {
          status: 429,
          headers: {
            "retry-after": Math.ceil(rateLimit.retryAfterMs / 1000).toString(),
          },
        }
      );
    }

    const { searchParams } = new URL(req.url);
    const rawType = searchParams.get("type");
    const rawStatus = searchParams.get("status");
    const rawFrom = searchParams.get("from");
    const rawTo = searchParams.get("to");
    const escrowId = searchParams.get("escrowId") || undefined;
    const requestedUserId = searchParams.get("userId") || undefined;
    const isAdmin = hasAdminPermission(session.user.role, "TRANSACTION_GLOBAL_READ");
    const rawLimit = Number.parseInt(searchParams.get("limit") || "", 10);
    const limit = Number.isFinite(rawLimit)
      ? Math.min(Math.max(rawLimit, 1), MAX_EXPORT_LIMIT)
      : DEFAULT_EXPORT_LIMIT;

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

    const transactions = await db.transaction.findMany({
      where,
      include: {
        user: {
          select: {
            id: true,
            name: true,
            email: true,
          },
        },
        escrow: {
          select: {
            id: true,
            title: true,
            status: true,
          },
        },
      },
      orderBy: { createdAt: "desc" },
      take: limit,
    });

    const header = [
      "createdAt",
      "transactionId",
      "reference",
      "externalReference",
      "type",
      "status",
      "amountNaira",
      "currency",
      "userId",
      "userEmail",
      "userName",
      "escrowId",
      "escrowTitle",
      "escrowStatus",
      "description",
    ];

    const rows = transactions.map((transaction) => [
      transaction.createdAt.toISOString(),
      transaction.id,
      transaction.reference,
      transaction.externalRef || "",
      transaction.type,
      transaction.status,
      (Number(transaction.amount) / 100).toFixed(2),
      transaction.currency,
      transaction.userId,
      transaction.user.email,
      transaction.user.name || "",
      transaction.escrowId || "",
      transaction.escrow?.title || "",
      transaction.escrow?.status || "",
      transaction.description || "",
    ]);

    const csv = [header, ...rows].map((row) => row.map(csvCell).join(",")).join("\n");
    const filenameDate = new Date().toISOString().slice(0, 10);

    return new NextResponse(csv, {
      status: 200,
      headers: {
        "content-type": "text/csv; charset=utf-8",
        "content-disposition": `attachment; filename="transactions-${filenameDate}.csv"`,
        "cache-control": "no-store",
      },
    });
  } catch (error) {
    console.error("Transactions export error:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

