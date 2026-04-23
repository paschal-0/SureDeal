import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { auth } from "@/lib/auth";
import { reopenDisputeByAdmin } from "@/lib/escrow-engine";
import { writeAdminAuditLog } from "@/lib/audit-log";
import { getRequestIp } from "@/lib/rate-limit";
import { hasAdminPermission } from "@/lib/rbac";
import { logger } from "@/lib/logger";

const reopenSchema = z.object({
  note: z.string().trim().min(12).max(5000),
});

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
    const validated = reopenSchema.parse(body);

    const dispute = await reopenDisputeByAdmin({
      disputeId: id,
      adminId: session.user.id,
      note: validated.note,
    });

    await writeAdminAuditLog({
      actorId: session.user.id,
      action: "admin.dispute.reopen",
      targetType: "dispute",
      targetId: id,
      ipAddress: getRequestIp(req.headers),
      userAgent: req.headers.get("user-agent") || undefined,
      metadata: {
        note: validated.note,
      },
    });

    return NextResponse.json({
      message: "Dispute reopened",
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

    logger.error("Admin dispute reopen error", {
      error: error instanceof Error ? error.message : "unknown",
    });
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}
