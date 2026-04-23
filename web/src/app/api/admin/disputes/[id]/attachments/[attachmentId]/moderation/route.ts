import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { writeAdminAuditLog } from "@/lib/audit-log";
import { getRequestIp } from "@/lib/rate-limit";
import { notifyUsers } from "@/lib/notifications";
import { hasAdminPermission } from "@/lib/rbac";
import { logger } from "@/lib/logger";

const moderationSchema = z
  .object({
    status: z.enum(["APPROVED", "REJECTED"]),
    reason: z.string().trim().max(1000).optional(),
  })
  .superRefine((value, ctx) => {
    if (value.status === "REJECTED" && (!value.reason || value.reason.length < 8)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["reason"],
        message: "Reason must be at least 8 characters when rejecting an attachment.",
      });
    }
  });

export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string; attachmentId: string }> }
) {
  try {
    const session = await auth();
    if (!session?.user?.id) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    if (!hasAdminPermission(session.user.role, "DISPUTE_MANAGE")) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const { id, attachmentId } = await params;
    const body = await req.json();
    const validated = moderationSchema.parse(body);

    const attachment = await db.disputeMessageAttachment.findUnique({
      where: { id: attachmentId },
      include: {
        dispute: {
          include: {
            escrow: {
              select: { id: true, title: true },
            },
          },
        },
      },
    });
    if (!attachment || attachment.disputeId !== id) {
      return NextResponse.json({ error: "Attachment not found" }, { status: 404 });
    }

    const moderated = await db.disputeMessageAttachment.update({
      where: { id: attachment.id },
      data: {
        moderationStatus: validated.status,
        moderationReason: validated.reason || null,
        moderatedById: session.user.id,
        moderatedAt: new Date(),
      },
    });

    await db.disputeEvent.create({
      data: {
        disputeId: attachment.disputeId,
        actorId: session.user.id,
        eventType: "STATUS_CHANGED",
        title:
          validated.status === "APPROVED"
            ? "Attachment approved"
            : "Attachment rejected",
        detail: validated.reason || undefined,
        metadata: {
          attachmentId: attachment.id,
          status: validated.status,
        },
      },
    });

    await notifyUsers([
      {
        userId: attachment.uploadedById,
        type: "SYSTEM",
        title:
          validated.status === "APPROVED"
            ? "Attachment approved"
            : "Attachment rejected",
        message:
          validated.status === "APPROVED"
            ? `Your dispute attachment "${attachment.fileName}" is now visible in thread.`
            : `Your dispute attachment "${attachment.fileName}" was rejected by admin review.`,
        link: `/dashboard/escrows/${attachment.dispute.escrow.id}`,
        metadata: {
          disputeId: attachment.disputeId,
          attachmentId: attachment.id,
          moderationStatus: validated.status,
        },
      },
    ]);

    await writeAdminAuditLog({
      actorId: session.user.id,
      action: "admin.dispute.attachment.moderate",
      targetType: "dispute_attachment",
      targetId: attachment.id,
      ipAddress: getRequestIp(req.headers),
      userAgent: req.headers.get("user-agent") || undefined,
      metadata: {
        disputeId: attachment.disputeId,
        status: validated.status,
        reason: validated.reason || null,
      },
    });

    return NextResponse.json({
      message: "Attachment moderation updated",
      attachment: moderated,
    });
  } catch (error) {
    if (error instanceof Error) {
      if (error.name === "ZodError") {
        return NextResponse.json(
          { error: "Validation failed", details: error },
          { status: 400 }
        );
      }
      return NextResponse.json({ error: error.message }, { status: 400 });
    }
    logger.error("Dispute attachment moderation error", {
      error: error instanceof Error ? error.message : "unknown",
    });
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}
