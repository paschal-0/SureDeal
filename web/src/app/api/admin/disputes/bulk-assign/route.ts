import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { writeAdminAuditLog } from "@/lib/audit-log";
import { bulkAssignDisputesByAdmin } from "@/lib/escrow-engine";
import { logger } from "@/lib/logger";
import { getRequestIp } from "@/lib/rate-limit";
import { hasAdminPermission } from "@/lib/rbac";
import { adminBulkAssignDisputesSchema } from "@/lib/validations";

export async function POST(req: NextRequest) {
  try {
    const session = await auth();
    if (!session?.user?.id) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    if (!hasAdminPermission(session.user.role, "DISPUTE_MANAGE")) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const body = await req.json();
    const validated = adminBulkAssignDisputesSchema.parse(body);

    const result = await bulkAssignDisputesByAdmin({
      disputeIds: validated.disputeIds,
      assigneeId: validated.assigneeId,
      adminId: session.user.id,
    });

    await writeAdminAuditLog({
      actorId: session.user.id,
      action: "admin.dispute.assignment.bulk",
      targetType: "dispute",
      targetId: result.affectedCount === 1 ? validated.disputeIds[0] : undefined,
      ipAddress: getRequestIp(req.headers),
      userAgent: req.headers.get("user-agent") || undefined,
      metadata: {
        disputeIds: validated.disputeIds,
        assigneeId: validated.assigneeId,
        affectedCount: result.affectedCount,
      },
    });

    return NextResponse.json({
      message: "Bulk dispute assignment updated",
      result,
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

    logger.error("Admin dispute bulk assignment error", {
      error: error instanceof Error ? error.message : "unknown",
    });
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
