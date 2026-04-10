import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { writeAdminAuditLog } from "@/lib/audit-log";
import { logger } from "@/lib/logger";
import { approveAndDispatchQueuedPayout } from "@/lib/payout-orchestration";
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

    const body = await req.json().catch(() => ({}));
    const note = typeof body?.note === "string" ? body.note.trim() : undefined;
    const { id } = await params;

    const payout = await approveAndDispatchQueuedPayout({
      payoutTransactionId: id,
      approverId: session.user.id,
      note,
    });

    await writeAdminAuditLog({
      actorId: session.user.id,
      action: "admin.payout.approve",
      targetType: "transaction",
      targetId: id,
      ipAddress:
        req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
        req.headers.get("x-real-ip") ||
        "unknown",
      userAgent: req.headers.get("user-agent") || undefined,
      metadata: {
        note,
        payoutStatus: payout.status,
      },
    });

    return NextResponse.json({
      message: "Payout approved and dispatched",
      payout,
    });
  } catch (error) {
    logger.error("Payout approval error", {
      error: error instanceof Error ? error.message : "unknown",
    });
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Internal server error" },
      { status: 400 }
    );
  }
}
