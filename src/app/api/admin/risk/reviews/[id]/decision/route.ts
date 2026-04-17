import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { auth } from "@/lib/auth";
import { applyRiskReviewDecision } from "@/lib/risk-review";
import { hasAdminPermission } from "@/lib/rbac";

const bodySchema = z.object({
  decision: z.enum(["ACKNOWLEDGE", "APPROVE", "REJECT", "REQUEST_STEP_UP", "TEMP_BLOCK"]),
  note: z.string().trim().max(1000).optional(),
});

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const session = await auth();
  if (!session?.user?.id) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  if (!hasAdminPermission(session.user.role, "DISPUTE_MANAGE")) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  try {
    const { id } = await params;
    const body = bodySchema.parse(await req.json());

    const updated = await applyRiskReviewDecision({
      caseId: id,
      actorId: session.user.id,
      decision: body.decision,
      note: body.note,
    });

    return NextResponse.json({
      message: "Risk review decision applied",
      reviewCase: updated,
    });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json(
        { error: "Validation failed", details: error.flatten() },
        { status: 400 }
      );
    }

    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Failed to apply decision" },
      { status: 400 }
    );
  }
}
