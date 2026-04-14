import fs from "fs/promises";
import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { canAccessDisputeThread } from "@/lib/dispute-thread";
import { isLocalEvidenceUrl, resolveLocalEvidencePath } from "@/lib/evidence-storage";
import { hasAdminPermission } from "@/lib/rbac";

export const runtime = "nodejs";

function sanitizeDownloadFileName(input: string) {
  return input.replace(/[^\w.\- ]/g, "_");
}

export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string; attachmentId: string }> }
) {
  const session = await auth();
  if (!session?.user?.id) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { id, attachmentId } = await params;
  const attachment = await db.disputeMessageAttachment.findUnique({
    where: { id: attachmentId },
    include: {
      dispute: {
        include: {
          escrow: {
            select: {
              buyerId: true,
              sellerId: true,
            },
          },
        },
      },
    },
  });
  if (!attachment || attachment.disputeId !== id) {
    return NextResponse.json({ error: "Attachment not found" }, { status: 404 });
  }

  if (
    !canAccessDisputeThread({
      userId: session.user.id,
      role: session.user.role,
      buyerId: attachment.dispute.escrow.buyerId,
      sellerId: attachment.dispute.escrow.sellerId,
    })
  ) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const isAdmin = hasAdminPermission(session.user.role, "DISPUTE_MANAGE");
  const canView =
    isAdmin ||
    attachment.uploadedById === session.user.id ||
    attachment.moderationStatus === "APPROVED";
  if (!canView) {
    return NextResponse.json(
      { error: "Attachment is pending moderation." },
      { status: 403 }
    );
  }

  if (isLocalEvidenceUrl(attachment.fileUrl)) {
    const absolutePath = resolveLocalEvidencePath(attachment.fileUrl);
    const content = await fs.readFile(absolutePath);
    const fileName = sanitizeDownloadFileName(attachment.fileName || "attachment");

    return new NextResponse(content, {
      status: 200,
      headers: {
        "content-type": attachment.fileType || "application/octet-stream",
        "content-disposition": `attachment; filename="${fileName}"`,
        "cache-control": "private, max-age=60",
      },
    });
  }

  return NextResponse.redirect(attachment.fileUrl, 307);
}
