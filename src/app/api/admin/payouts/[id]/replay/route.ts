import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { writeAdminAuditLog } from "@/lib/audit-log";
import { logger } from "@/lib/logger";
import { replayDeadLetteredPayout } from "@/lib/payout-orchestration";
import { hasAdminPermission } from "@/lib/rbac";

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
    const updated = await replayDeadLetteredPayout(id, session.user.id);

    await writeAdminAuditLog({
      actorId: session.user.id,
      action: "admin.payout.replay",
      targetType: "transaction",
      targetId: id,
      ipAddress:
        req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
        req.headers.get("x-real-ip") ||
        "unknown",
      userAgent: req.headers.get("user-agent") || undefined,
      metadata: {
        payoutStatus: updated.status,
      },
    });

    return NextResponse.json({
      message: "Dead-letter payout scheduled for replay",
      payout: updated,
    });
  } catch (error) {
    logger.error("Payout replay error", {
      error: error instanceof Error ? error.message : "unknown",
    });
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Internal server error" },
      { status: 400 }
    );
  }
}
