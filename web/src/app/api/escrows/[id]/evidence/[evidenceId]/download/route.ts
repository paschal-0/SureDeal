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
  _req: NextRequest,
  { params }: { params: Promise<{ id: string; evidenceId: string }> }
) {
  try {
    const user = await getRequestUser(_req);
    if (!user?.id) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { id, evidenceId } = await params;
    const evidence = await db.escrowEvidence.findUnique({
      where: { id: evidenceId },
      include: {
        escrow: {
          select: {
            id: true,
            buyerId: true,
            sellerId: true,
          },
        },
      },
    });
    if (!evidence || evidence.escrowId !== id) {
      return NextResponse.json({ error: "Evidence not found" }, { status: 404 });
    }

    const isAdmin = hasAdminPermission(user.role, "ESCROW_GLOBAL_READ");
    const isParticipant =
      evidence.escrow.buyerId === user.id ||
      evidence.escrow.sellerId === user.id;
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
    logger.error("Download escrow stage evidence error", {
      error: error instanceof Error ? error.message : "unknown",
    });
    return NextResponse.json(
      { error: "Failed to download evidence" },
      { status: 500 }
    );
  }
}
