import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { writeAdminAuditLog } from "@/lib/audit-log";
import { getRequestIp } from "@/lib/rate-limit";
import { hasAdminPermission } from "@/lib/rbac";
import { adminAssignDisputeSchema } from "@/lib/validations";
import { logger } from "@/lib/logger";

export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const session = await auth();
    if (!session?.user?.id) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    if (!hasAdminPermission(session.user.role, "DISPUTE_MANAGE")) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const { id } = await params;
    const body = await req.json();
    const validated = adminAssignDisputeSchema.parse({
      ...body,
      disputeId: id,
    });

    const dispute = await db.dispute.findUnique({
      where: { id },
      select: {
        id: true,
        status: true,
        assignedAdminId: true,
      },
    });

    if (!dispute) {
      return NextResponse.json({ error: "Dispute not found" }, { status: 404 });
    }

    let assignee:
      | {
          id: string;
          name: string | null;
          email: string;
          role: string;
        }
      | null = null;

    if (validated.assigneeId) {
      assignee = await db.user.findUnique({
        where: { id: validated.assigneeId },
        select: {
          id: true,
          name: true,
          email: true,
          role: true,
        },
      });

      if (!assignee || !hasAdminPermission(assignee.role, "DISPUTE_MANAGE")) {
        return NextResponse.json(
          { error: "Assignee must be a dispute admin user" },
          { status: 400 }
        );
      }
    }

    const assignedAt = assignee ? new Date() : null;
    const updated = await db.dispute.update({
      where: { id },
      data: {
        assignedAdminId: assignee?.id ?? null,
        assignedAt,
      },
      select: {
        id: true,
        status: true,
        assignedAdminId: true,
        assignedAt: true,
        assignedAdmin: {
          select: {
            id: true,
            name: true,
            email: true,
          },
        },
      },
    });

    await writeAdminAuditLog({
      actorId: session.user.id,
      action: "admin.dispute.assignment.update",
      targetType: "dispute",
      targetId: id,
      ipAddress: getRequestIp(req.headers),
      userAgent: req.headers.get("user-agent") || undefined,
      metadata: {
        previousAssigneeId: dispute.assignedAdminId,
        assigneeId: updated.assignedAdminId,
        status: updated.status,
      },
    });

    return NextResponse.json({
      message: updated.assignedAdminId
        ? "Dispute assignment updated"
        : "Dispute unassigned",
      dispute: updated,
    });
  } catch (error) {
    if (error instanceof Error) {
      if (error.name === "ZodError") {
        return NextResponse.json(
          { error: "Validation failed", details: error },
          { status: 400 }
        );
      }
      return NextResponse.json({ error: error.message }, { status: 400 });
    }

    logger.error("Admin dispute assignment error", {
      error: error instanceof Error ? error.message : "unknown",
    });
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}
