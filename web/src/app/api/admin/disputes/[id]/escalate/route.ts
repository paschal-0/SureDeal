import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { writeAdminAuditLog } from "@/lib/audit-log";
import { escalateDisputeByAdmin } from "@/lib/escrow-engine";
import { logger } from "@/lib/logger";
import { getRequestIp } from "@/lib/rate-limit";
import { hasAdminPermission } from "@/lib/rbac";
import { adminEscalateDisputeSchema } from "@/lib/validations";

export async function POST(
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
    const validated = adminEscalateDisputeSchema.parse({ ...body, disputeId: id });

    const dispute = await escalateDisputeByAdmin({
      disputeId: id,
      level: validated.level,
      reason: validated.reason,
      adminId: session.user.id,
    });

    await writeAdminAuditLog({
      actorId: session.user.id,
      action: "admin.dispute.escalation.update",
      targetType: "dispute",
      targetId: id,
      ipAddress: getRequestIp(req.headers),
      userAgent: req.headers.get("user-agent") || undefined,
      metadata: {
        level: validated.level,
        reason: validated.reason,
      },
    });

    return NextResponse.json({
      message: "Dispute escalation updated",
      dispute,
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

    logger.error("Admin dispute escalation error", {
      error: error instanceof Error ? error.message : "unknown",
    });
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
