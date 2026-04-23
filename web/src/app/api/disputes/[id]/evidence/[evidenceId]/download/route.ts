import fs from "fs/promises";
import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { isLocalEvidenceUrl, resolveLocalEvidencePath } from "@/lib/evidence-storage";
import { logger } from "@/lib/logger";
import { hasAdminPermission } from "@/lib/rbac";
import { getRequestUser } from "@/lib/request-user";

export const runtime = "nodejs";

function sanitizeDownloadFileName(input: string) {
  return input.replace(/[^\w.\- ]/g, "_");
}

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string; evidenceId: string }> }
) {
  try {
    const user = await getRequestUser(req);
    if (!user?.id) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { id, evidenceId } = await params;

    const evidence = await db.evidence.findUnique({
      where: { id: evidenceId },
      include: {
        dispute: {
          include: {
            escrow: {
              select: { buyerId: true, sellerId: true },
            },
          },
        },
      },
    });

    if (!evidence || evidence.disputeId !== id) {
      return NextResponse.json({ error: "Evidence not found" }, { status: 404 });
    }

    const isAdmin = hasAdminPermission(user.role, "DISPUTE_MANAGE");
    const isParticipant =
      evidence.dispute.escrow.buyerId === user.id ||
      evidence.dispute.escrow.sellerId === user.id;

    if (!isAdmin && !isParticipant) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    if (isLocalEvidenceUrl(evidence.fileUrl)) {
      const absolutePath = resolveLocalEvidencePath(evidence.fileUrl);
      const content = await fs.readFile(absolutePath);
      const fileName = sanitizeDownloadFileName(evidence.fileName || "evidence");

      return new NextResponse(content, {
        status: 200,
        headers: {
          "content-type": evidence.fileType || "application/octet-stream",
          "content-disposition": `attachment; filename="${fileName}"`,
          "cache-control": "private, max-age=60",
        },
      });
    }

    return NextResponse.redirect(evidence.fileUrl, 307);
  } catch (error) {
    logger.error("Download dispute evidence error", {
      error: error instanceof Error ? error.message : "unknown",
    });
    return NextResponse.json(
      { error: "Failed to download evidence" },
      { status: 500 }
    );
  }
}
