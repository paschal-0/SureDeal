import { SecurityReviewStatus } from "@prisma/client";
import { NextRequest, NextResponse } from "next/server";
import { writeAdminAuditLog } from "@/lib/audit-log";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { logger } from "@/lib/logger";
import { getRequestIp } from "@/lib/rate-limit";
import { hasAdminPermission } from "@/lib/rbac";
import { adminFinalizeSecurityReviewSchema } from "@/lib/validations";

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const session = await auth();
    if (!session?.user?.id) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    if (!hasAdminPermission(session.user.role, "MANAGE_USER_STATE")) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const { id } = await params;
    const body = await req.json();
    const validated = adminFinalizeSecurityReviewSchema.parse({
      ...body,
      userId: id,
    });

    const existing = await db.user.findUnique({
      where: { id },
      select: {
        id: true,
        securityReviewStatus: true,
        securityReviewCompletedAt: true,
      },
    });
    if (!existing) {
      return NextResponse.json({ error: "User not found" }, { status: 404 });
    }

    const updated = await db.user.update({
      where: { id },
      data: {
        securityReviewStatus: SecurityReviewStatus.COMPLETED,
        securityReviewCompletedAt: new Date(),
      },
      select: {
        id: true,
        securityReviewStatus: true,
        securityReviewCompletedAt: true,
      },
    });

    await writeAdminAuditLog({
      actorId: session.user.id,
      action: "admin.user.security_review.finalize",
      targetType: "user",
      targetId: id,
      ipAddress: getRequestIp(req.headers),
      userAgent: req.headers.get("user-agent") || undefined,
      metadata: {
        fromStatus: existing.securityReviewStatus,
        toStatus: updated.securityReviewStatus,
        notes: validated.notes,
      },
    });

    return NextResponse.json({
      message: "Security review finalized",
      user: {
        id: updated.id,
        securityReviewStatus: updated.securityReviewStatus,
        securityReviewCompletedAt:
          updated.securityReviewCompletedAt?.toISOString() ?? null,
      },
    });
  } catch (error) {
    if (error instanceof Error && error.name === "ZodError") {
      return NextResponse.json(
        { error: "Validation failed", details: error },
        { status: 400 }
      );
    }
    logger.error("Admin security review finalize error", {
      error: error instanceof Error ? error.message : "unknown",
    });
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}

