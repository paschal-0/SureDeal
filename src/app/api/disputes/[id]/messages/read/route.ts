import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import {
  canAccessDisputeThread,
  markDisputeThreadRead,
} from "@/lib/dispute-thread";

export async function POST(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const session = await auth();
  if (!session?.user?.id) {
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
      userId: session.user.id,
      role: session.user.role,
      buyerId: dispute.escrow.buyerId,
      sellerId: dispute.escrow.sellerId,
    })
  ) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  await markDisputeThreadRead({
    disputeId: id,
    userId: session.user.id,
  });

  return NextResponse.json({
    message: "Dispute thread marked as read",
    unreadCount: 0,
  });
}
