import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import {
  canAccessDisputeThread,
  markDisputeThreadRead,
} from "@/lib/dispute-thread";
import { getRequestUser } from "@/lib/request-user";

export async function POST(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const user = await getRequestUser(_req);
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

  await markDisputeThreadRead({
    disputeId: id,
    userId: user.id,
  });

  return NextResponse.json({
    message: "Dispute thread marked as read",
    unreadCount: 0,
  });
}
