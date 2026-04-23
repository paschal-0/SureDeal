import { Prisma } from "@prisma/client";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { writeAdminAuditLog } from "@/lib/audit-log";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { notifyUsers } from "@/lib/notifications";
import { logger } from "@/lib/logger";
import { hasAdminPermission } from "@/lib/rbac";

const schema = z.object({
  note: z.string().trim().min(8).max(1000),
});

function toMetaObject(value: Prisma.JsonValue | null): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  return value as Record<string, unknown>;
}

function readNumber(value: unknown) {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string") {
    const parsed = Number.parseInt(value, 10);
    if (Number.isFinite(parsed)) return parsed;
  }
  return 0;
}

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const session = await auth();
    if (!session?.user?.id) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    if (!hasAdminPermission(session.user.role, "FINANCE_MANAGE")) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const { id } = await params;
    const body = await req.json();
    const validated = schema.parse(body);

    const existing = await db.transaction.findUnique({
      where: { id },
      select: {
        id: true,
        userId: true,
        reference: true,
        status: true,
        metadata: true,
      },
    });

    if (!existing) {
      return NextResponse.json({ error: "Transaction not found" }, { status: 404 });
    }

    const existingMeta = toMetaObject(existing.metadata);
    const previousCount = readNumber(existingMeta.escalationCount);

    const mergedMeta: Prisma.InputJsonObject = {
      ...existingMeta,
      escalationCount: previousCount + 1,
      escalatedToOperations: true,
      lastEscalation: {
        note: validated.note,
        escalatedAt: new Date().toISOString(),
        escalatedBy: session.user.id,
        statusAtEscalation: existing.status,
      },
    };

    const updated = await db.transaction.update({
      where: { id },
      data: {
        metadata: mergedMeta,
      },
      select: {
        id: true,
        status: true,
        updatedAt: true,
        reference: true,
      },
    });

    await writeAdminAuditLog({
      actorId: session.user.id,
      action: "admin.finance.escalate",
      targetType: "transaction",
      targetId: updated.id,
      ipAddress:
        req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
        req.headers.get("x-real-ip") ||
        "unknown",
      userAgent: req.headers.get("user-agent") || undefined,
      metadata: {
        reference: existing.reference,
        status: existing.status,
        note: validated.note,
        escalationCount: previousCount + 1,
      },
    });

    await notifyUsers([
      {
        userId: existing.userId,
        type: "SYSTEM",
        title: "Transaction under operations review",
        message: `Your transaction ${existing.reference} was escalated to operations for further review.`,
        link: "/dashboard/transactions",
        metadata: {
          transactionId: existing.id,
          status: updated.status,
        },
      },
    ]);

    return NextResponse.json({
      message: "Transaction escalated to operations",
      transaction: updated,
    });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json(
        { error: "Validation failed", details: error.flatten() },
        { status: 400 }
      );
    }
    logger.error("Admin finance escalate error", {
      error: error instanceof Error ? error.message : "unknown",
    });
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
