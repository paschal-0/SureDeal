import crypto from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import {
  canAccessDisputeThread,
  canPostInDisputeStatus,
} from "@/lib/dispute-thread";
import {
  isAllowedEvidenceMimeType,
  maxEvidenceFileSizeForMimeType,
} from "@/lib/evidence-config";
import { uploadEvidenceFile } from "@/lib/evidence-storage";
import { logger } from "@/lib/logger";
import { notifyUsers } from "@/lib/notifications";
import { hasAdminPermission } from "@/lib/rbac";

export const runtime = "nodejs";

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
    const dispute = await db.dispute.findUnique({
      where: { id },
      select: {
        id: true,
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
        { error: "Dispute thread is read-only. Admin must reopen to add attachments." },
        { status: 400 }
      );
    }

    const formData = await req.formData();
    const file = formData.get("file");
    if (!(file instanceof File)) {
      return NextResponse.json({ error: "File is required" }, { status: 400 });
    }
    if (!isAllowedEvidenceMimeType(file.type)) {
      return NextResponse.json(
        {
          error:
            "Unsupported file type. Allowed: PDF, JPG, PNG, WEBP, MP4, WEBM, MOV, plain text.",
        },
        { status: 400 }
      );
    }
    const maxFileSizeBytes = maxEvidenceFileSizeForMimeType(file.type);
    if (file.size <= 0 || file.size > maxFileSizeBytes) {
      return NextResponse.json(
        {
          error: `File size must be between 1 byte and ${Math.round(
            maxFileSizeBytes / (1024 * 1024)
          )}MB.`,
        },
        { status: 400 }
      );
    }

    const buffer = Buffer.from(await file.arrayBuffer());
    const fileHash = crypto.createHash("sha256").update(buffer).digest("hex");
    const uploaded = await uploadEvidenceFile({
      buffer,
      disputeId: dispute.id,
      userId: session.user.id,
      originalName: file.name || "attachment.bin",
      mimeType: file.type,
    });

    const isAdminActor = hasAdminPermission(session.user.role, "DISPUTE_MANAGE");
    const moderationStatus = isAdminActor ? "APPROVED" : "PENDING";
    const attachment = await db.disputeMessageAttachment.create({
      data: {
        disputeId: dispute.id,
        uploadedById: session.user.id,
        fileUrl: uploaded.fileUrl,
        fileHash,
        fileType: file.type,
        fileName: (file.name || "attachment").slice(0, 200),
        fileSize: file.size,
        moderationStatus,
      },
      include: {
        uploadedBy: { select: { id: true, name: true, email: true } },
      },
    });

    await db.disputeEvent.create({
      data: {
        disputeId: dispute.id,
        actorId: session.user.id,
        eventType: "MESSAGE_POSTED",
        title: "Message attachment uploaded",
        detail: `${attachment.fileName} uploaded for thread review.`,
        metadata: {
          attachmentId: attachment.id,
          moderationStatus,
        },
      },
    });

    if (!isAdminActor && dispute.assignedAdminId) {
      await notifyUsers([
        {
          userId: dispute.assignedAdminId,
          type: "SYSTEM",
          title: "Attachment pending moderation",
          message: `A new dispute attachment is awaiting moderation for escrow "${dispute.escrow.title}".`,
          link: `/dashboard/admin/disputes/${dispute.id}`,
          metadata: {
            disputeId: dispute.id,
            attachmentId: attachment.id,
          },
        },
      ]);
    }

    return NextResponse.json(
      {
        message: "Attachment uploaded",
        attachment: {
          id: attachment.id,
          fileName: attachment.fileName,
          fileType: attachment.fileType,
          fileSize: attachment.fileSize,
          moderationStatus: attachment.moderationStatus,
          createdAt: attachment.createdAt,
          downloadUrl: `/api/disputes/${dispute.id}/messages/attachments/${attachment.id}/download`,
        },
      },
      { status: 201 }
    );
  } catch (error) {
    logger.error("Upload dispute message attachment error", {
      error: error instanceof Error ? error.message : "unknown",
    });
    return NextResponse.json(
      { error: "Failed to upload attachment" },
      { status: 500 }
    );
  }
}
