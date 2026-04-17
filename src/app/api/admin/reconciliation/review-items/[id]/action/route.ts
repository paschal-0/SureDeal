import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { auth } from "@/lib/auth";
import { applyReconciliationReviewAction } from "@/lib/reconciliation-review";
import { hasAdminPermission } from "@/lib/rbac";

const bodySchema = z.object({
  action: z.enum(["ACKNOWLEDGE", "HOLD_PAYOUTS", "APPROVE_RELEASE", "RESOLVE", "ASSIGN"]),
  note: z.string().trim().max(1000).optional(),
  assigneeId: z.string().trim().min(6).max(100).optional(),
});

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const session = await auth();
  if (!session?.user?.id) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  if (!hasAdminPermission(session.user.role, "FINANCE_MANAGE")) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  try {
    const { id } = await params;
    const body = bodySchema.parse(await req.json());

    const updated = await applyReconciliationReviewAction({
      itemId: id,
      actorId: session.user.id,
      action: body.action,
      note: body.note,
      assigneeId: body.assigneeId,
    });

    return NextResponse.json({
      message: "Reconciliation review action applied",
      item: updated,
    });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json(
        { error: "Validation failed", details: error.flatten() },
        { status: 400 }
      );
    }

    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Failed to apply action" },
      { status: 400 }
    );
  }
}
