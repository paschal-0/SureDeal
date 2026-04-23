import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { auth } from "@/lib/auth";
import { applyIncidentWorkflowAction } from "@/lib/ops-incidents";
import { hasAdminPermission } from "@/lib/rbac";

const bodySchema = z.object({
  action: z.enum(["ACKNOWLEDGE", "ASSIGN", "ESCALATE", "RESOLVE", "REOPEN"]),
  assigneeId: z.string().trim().min(6).max(100).optional(),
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

  if (!hasAdminPermission(session.user.role, "OPERATIONS_RUN")) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  try {
    const { id } = await params;
    const body = bodySchema.parse(await req.json());

    const incident = await applyIncidentWorkflowAction({
      incidentId: id,
      actorId: session.user.id,
      action: body.action,
      assigneeId: body.assigneeId,
      note: body.note,
    });

    return NextResponse.json({
      message: "Incident action applied",
      incident,
    });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json(
        { error: "Validation failed", details: error.flatten() },
        { status: 400 }
      );
    }

    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Failed to apply incident action" },
      { status: 400 }
    );
  }
}
