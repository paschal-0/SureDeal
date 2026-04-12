import { NextRequest, NextResponse } from "next/server";
import { DisputeMessageAuthorRole, DisputeStatus } from "@prisma/client";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { logger } from "@/lib/logger";
import { notifyUsers } from "@/lib/notifications";
import { hasAdminPermission } from "@/lib/rbac";
import { createDisputeMessageSchema } from "@/lib/validations";

const WRITABLE_STATUSES: DisputeStatus[] = [
  "OPEN",
  "UNDER_REVIEW",
  "EVIDENCE_REQUESTED",
  "ESCALATED",
  "RESOLVED_BUYER",
  "RESOLVED_SELLER",
];

function canAccessDispute(params: {
  userId: string;
  role?: string;
  buyerId: string;
  sellerId: string;
}) {
  return (
    hasAdminPermission(params.role, "DISPUTE_MANAGE") ||
    params.userId === params.buyerId ||
    params.userId === params.sellerId
  );
}

function actorRoleForDispute(params: {
  userId: string;
  role?: string;
  buyerId: string;
  sellerId: string;
}): DisputeMessageAuthorRole {
  if (hasAdminPermission(params.role, "DISPUTE_MANAGE")) return "ADMIN";
  if (params.userId === params.buyerId) return "BUYER";
  return "SELLER";
}

export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const session = await auth();
    if (!session?.user?.id) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { id } = await params;
    const dispute = await db.dispute.findUnique({
      where: { id },
      select: {
        id: true,
        escrowId: true,
        status: true,
        escrow: { select: { buyerId: true, sellerId: true } },
        messages: {
          include: {
            author: { select: { id: true, name: true, email: true } },
          },
          orderBy: { createdAt: "asc" },
          take: 250,
        },
        events: {
          include: {
            actor: { select: { id: true, name: true, email: true } },
          },
          orderBy: { createdAt: "asc" },
          take: 400,
        },
      },
    });

    if (!dispute) {
      return NextResponse.json({ error: "Dispute not found" }, { status: 404 });
    }

    if (
      !canAccessDispute({
        userId: session.user.id,
        role: session.user.role,
        buyerId: dispute.escrow.buyerId,
        sellerId: dispute.escrow.sellerId,
      })
    ) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    return NextResponse.json({
      messages: dispute.messages,
      events: dispute.events,
    });
  } catch (error) {
    logger.error("List dispute messages error", {
      error: error instanceof Error ? error.message : "unknown",
    });
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const session = await auth();
    if (!session?.user?.id) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { id } = await params;
    const body = await req.json();
    const validated = createDisputeMessageSchema.parse({
      ...body,
      disputeId: id,
    });

    const dispute = await db.dispute.findUnique({
      where: { id },
      select: {
        id: true,
        escrowId: true,
        status: true,
        escrow: {
          select: {
            id: true,
            title: true,
            buyerId: true,
            sellerId: true,
          },
        },
      },
    });

    if (!dispute) {
      return NextResponse.json({ error: "Dispute not found" }, { status: 404 });
    }

    if (
      !canAccessDispute({
        userId: session.user.id,
        role: session.user.role,
        buyerId: dispute.escrow.buyerId,
        sellerId: dispute.escrow.sellerId,
      })
    ) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    if (!WRITABLE_STATUSES.includes(dispute.status)) {
      return NextResponse.json(
        { error: "Dispute thread is closed for new messages." },
        { status: 400 }
      );
    }

    const authorRole = actorRoleForDispute({
      userId: session.user.id,
      role: session.user.role,
      buyerId: dispute.escrow.buyerId,
      sellerId: dispute.escrow.sellerId,
    });
    const now = new Date();

    const message = await db.$transaction(async (tx) => {
      const createdMessage = await tx.disputeMessage.create({
        data: {
          disputeId: dispute.id,
          authorId: session.user.id,
          authorRole,
          message: validated.message.trim(),
        },
        include: {
          author: { select: { id: true, name: true, email: true } },
        },
      });

      await tx.dispute.update({
        where: { id: dispute.id },
        data:
          authorRole === "ADMIN"
            ? { lastAdminResponseAt: now }
            : { lastPartyResponseAt: now },
      });

      await tx.disputeEvent.create({
        data: {
          disputeId: dispute.id,
          actorId: session.user.id,
          eventType: "MESSAGE_POSTED",
          title: "New message posted",
          detail:
            validated.message.length > 180
              ? `${validated.message.slice(0, 180)}...`
              : validated.message,
          metadata: {
            authorRole,
          },
        },
      });

      return createdMessage;
    });

    const recipients = [dispute.escrow.buyerId, dispute.escrow.sellerId].filter(
      (userId, idx, arr) => userId !== session.user.id && arr.indexOf(userId) === idx
    );
    if (recipients.length > 0) {
      await notifyUsers(
        recipients.map((userId) => ({
          userId,
          type: "SYSTEM" as const,
          title: "New dispute message",
          message: `A new message was posted on dispute for escrow "${dispute.escrow.title}".`,
          link: `/dashboard/escrows/${dispute.escrow.id}`,
          metadata: {
            disputeId: dispute.id,
            escrowId: dispute.escrow.id,
          },
        }))
      );
    }

    return NextResponse.json(
      {
        message: "Dispute message sent",
        item: message,
      },
      { status: 201 }
    );
  } catch (error) {
    if (error instanceof Error && error.name === "ZodError") {
      return NextResponse.json(
        { error: "Validation failed", details: error },
        { status: 400 }
      );
    }

    logger.error("Create dispute message error", {
      error: error instanceof Error ? error.message : "unknown",
    });
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}
