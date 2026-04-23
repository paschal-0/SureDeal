import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import {
  canAccessDisputeThread,
  markDisputeParticipantSeen,
} from "@/lib/dispute-thread";
import { getRequestUser } from "@/lib/request-user";

const presenceSchema = z.object({
  typing: z.boolean().optional(),
});

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const user = await getRequestUser(req);
  if (!user?.id) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { id } = await params;
  const dispute = await db.dispute.findUnique({
    where: { id },
    select: {
      id: true,
      escrow: {
        select: { buyerId: true, sellerId: true },
      },
    },
  });
  if (!dispute) {
    return NextResponse.json({ error: "Dispute not found" }, { status: 404 });
  }

  if (
    !canAccessDisputeThread({
      userId: user.id,
      role: user.role,
      buyerId: dispute.escrow.buyerId,
      sellerId: dispute.escrow.sellerId,
    })
  ) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const body = await req.json().catch(() => ({}));
  const validated = presenceSchema.parse(body);

  const state = await markDisputeParticipantSeen({
    disputeId: id,
    userId: user.id,
    typing: validated.typing,
  });

  return NextResponse.json({
    message: "Presence updated",
    state: {
      lastSeenAt: state.lastSeenAt,
      typingUntil: state.typingUntil,
    },
  });
}
