import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { writeAdminAuditLog } from "@/lib/audit-log";
import { completeDisputeDecisionChecklist } from "@/lib/escrow-engine";
import { logger } from "@/lib/logger";
import { getRequestIp } from "@/lib/rate-limit";
import { hasAdminPermission } from "@/lib/rbac";
import { adminDisputeChecklistSchema } from "@/lib/validations";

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
    const validated = adminDisputeChecklistSchema.parse({ ...body, disputeId: id });

    const dispute = await completeDisputeDecisionChecklist({
      disputeId: id,
      timelineIntegrity: validated.timelineIntegrity,
      evidenceCompleteness: validated.evidenceCompleteness,
      kycStatusVerified: validated.kycStatusVerified,
      payoutHoldChecked: validated.payoutHoldChecked,
      note: validated.note,
      adminId: session.user.id,
    });

    await writeAdminAuditLog({
      actorId: session.user.id,
      action: "admin.dispute.checklist.update",
      targetType: "dispute",
      targetId: id,
      ipAddress: getRequestIp(req.headers),
      userAgent: req.headers.get("user-agent") || undefined,
      metadata: {
        timelineIntegrity: validated.timelineIntegrity,
        evidenceCompleteness: validated.evidenceCompleteness,
        kycStatusVerified: validated.kycStatusVerified,
        payoutHoldChecked: validated.payoutHoldChecked,
      },
    });

    return NextResponse.json({
      message: "Decision checklist updated",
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

    logger.error("Admin dispute checklist update error", {
      error: error instanceof Error ? error.message : "unknown",
    });
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
