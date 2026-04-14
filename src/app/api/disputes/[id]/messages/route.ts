import { NextRequest, NextResponse } from "next/server";
import { DisputeMessageAuthorRole } from "@prisma/client";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import {
  canAccessDisputeThread,
  canPostInDisputeStatus,
  getDisputeThreadState,
} from "@/lib/dispute-thread";
import { logger } from "@/lib/logger";
import { notifyUsers } from "@/lib/notifications";
import { hasAdminPermission } from "@/lib/rbac";
import { createDisputeMessageSchema } from "@/lib/validations";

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
    const disputeMeta = await db.dispute.findUnique({
      where: { id },
      select: {
        id: true,
        escrow: { select: { buyerId: true, sellerId: true } },
      },
    });
    if (!disputeMeta) {
      return NextResponse.json({ error: "Dispute not found" }, { status: 404 });
    }

    if (
      !canAccessDisputeThread({
        userId: session.user.id,
        role: session.user.role,
        buyerId: disputeMeta.escrow.buyerId,
        sellerId: disputeMeta.escrow.sellerId,
      })
    ) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const thread = await getDisputeThreadState({
      disputeId: id,
      viewerId: session.user.id,
      viewerRole: session.user.role,
    });
    if (!thread) {
      return NextResponse.json({ error: "Dispute not found" }, { status: 404 });
    }

    return NextResponse.json(thread);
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
        assignedAdminId: true,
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
      !canAccessDisputeThread({
        userId: session.user.id,
        role: session.user.role,
        buyerId: dispute.escrow.buyerId,
        sellerId: dispute.escrow.sellerId,
      })
    ) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    if (!canPostInDisputeStatus(dispute.status)) {
      return NextResponse.json(
        {
          error:
            "Dispute thread is read-only after resolution. An admin must reopen it before posting.",
        },
        { status: 400 }
      );
    }

    const authorRole = actorRoleForDispute({
      userId: session.user.id,
      role: session.user.role,
      buyerId: dispute.escrow.buyerId,
      sellerId: dispute.escrow.sellerId,
    });
    const actorIsAdmin = authorRole === "ADMIN";
    const now = new Date();
    const attachmentIds = validated.attachmentIds || [];
    const participants = [
      dispute.escrow.buyerId,
      dispute.escrow.sellerId,
      dispute.assignedAdminId || undefined,
    ].filter((value): value is string => Boolean(value));

    const message = await db.$transaction(async (tx) => {
      await tx.disputeParticipantState.createMany({
        data: participants.map((userId) => ({
          disputeId: dispute.id,
          userId,
          unreadCount: 0,
        })),
        skipDuplicates: true,
      });

      const createdMessage = await tx.disputeMessage.create({
        data: {
          disputeId: dispute.id,
          authorId: session.user.id,
          authorRole,
          message: validated.message.trim(),
          metadata: attachmentIds.length
            ? {
                attachmentIds,
              }
            : undefined,
        },
        include: {
          author: { select: { id: true, name: true, email: true } },
        },
      });

      if (attachmentIds.length > 0) {
        const pendingAttachments = await tx.disputeMessageAttachment.findMany({
          where: {
            id: { in: attachmentIds },
            disputeId: dispute.id,
            messageId: null,
          },
        });
        if (pendingAttachments.length !== attachmentIds.length) {
          throw new Error("Some attachments are invalid or already linked.");
        }
        if (!actorIsAdmin) {
          const invalidOwnership = pendingAttachments.some(
            (item) => item.uploadedById !== session.user.id
          );
          if (invalidOwnership) {
            throw new Error("Only your pending attachments can be linked.");
          }
        }

        await tx.disputeMessageAttachment.updateMany({
          where: {
            id: { in: attachmentIds },
            disputeId: dispute.id,
            messageId: null,
          },
          data: {
            messageId: createdMessage.id,
          },
        });
      }

      await tx.dispute.update({
        where: { id: dispute.id },
        data:
          authorRole === "ADMIN"
            ? { lastAdminResponseAt: now }
            : { lastPartyResponseAt: now },
      });

      await tx.disputeParticipantState.upsert({
        where: {
          disputeId_userId: {
            disputeId: dispute.id,
            userId: session.user.id,
          },
        },
        create: {
          disputeId: dispute.id,
          userId: session.user.id,
          unreadCount: 0,
          lastReadAt: now,
          lastSeenAt: now,
          typingUntil: null,
        },
        update: {
          unreadCount: 0,
          lastReadAt: now,
          lastSeenAt: now,
          typingUntil: null,
        },
      });

      const recipients = participants.filter((userId) => userId !== session.user.id);
      await Promise.all(
        recipients.map((userId) =>
          tx.disputeParticipantState.update({
            where: {
              disputeId_userId: {
                disputeId: dispute.id,
                userId,
              },
            },
            data: {
              unreadCount: { increment: 1 },
            },
          })
        )
      );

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
            attachmentCount: attachmentIds.length,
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
            attachmentCount: attachmentIds.length,
          },
        }))
      );
    }

    const thread = await getDisputeThreadState({
      disputeId: dispute.id,
      viewerId: session.user.id,
      viewerRole: session.user.role,
    });
    const enriched =
      thread?.messages.find((item) => item.id === message.id) ||
      ({
        ...message,
        attachments: [],
      } as const);

    return NextResponse.json(
      {
        message: "Dispute message sent",
        item: enriched,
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
    if (error instanceof Error) {
      return NextResponse.json(
        { error: error.message },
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
