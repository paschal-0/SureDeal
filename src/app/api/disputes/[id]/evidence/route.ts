import crypto from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { DisputeStatus } from "@prisma/client";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import {
  isAllowedEvidenceMimeType,
  MAX_EVIDENCE_FILE_SIZE_BYTES,
  MAX_EVIDENCE_FILES_PER_DISPUTE,
} from "@/lib/evidence-config";
import { uploadEvidenceFile } from "@/lib/evidence-storage";
import { logger } from "@/lib/logger";
import { hasAdminPermission } from "@/lib/rbac";

export const runtime = "nodejs";

const ALLOWED_UPLOAD_STATUSES: DisputeStatus[] = [
  "OPEN",
  "UNDER_REVIEW",
  "EVIDENCE_REQUESTED",
  "ESCALATED",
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
      include: {
        escrow: {
          select: { buyerId: true, sellerId: true },
        },
        evidence: {
          include: {
            uploadedBy: { select: { id: true, name: true, email: true } },
          },
          orderBy: { createdAt: "desc" },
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

    const evidence = dispute.evidence.map((item) => ({
      ...item,
      downloadUrl: `/api/disputes/${dispute.id}/evidence/${item.id}/download`,
    }));

    return NextResponse.json({ evidence });
  } catch (error) {
    logger.error("List dispute evidence error", {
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

    const dispute = await db.dispute.findUnique({
      where: { id },
      include: {
        escrow: {
          select: { buyerId: true, sellerId: true },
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

    if (!ALLOWED_UPLOAD_STATUSES.includes(dispute.status)) {
      return NextResponse.json(
        { error: "Cannot upload evidence for a resolved dispute" },
        { status: 400 }
      );
    }

    const existingCount = await db.evidence.count({ where: { disputeId: id } });
    if (existingCount >= MAX_EVIDENCE_FILES_PER_DISPUTE) {
      return NextResponse.json(
        {
          error: `Maximum evidence files reached (${MAX_EVIDENCE_FILES_PER_DISPUTE})`,
        },
        { status: 400 }
      );
    }

    const formData = await req.formData();
    const file = formData.get("file");
    const descriptionRaw = formData.get("description");
    const description =
      typeof descriptionRaw === "string" ? descriptionRaw.trim() : undefined;

    if (!(file instanceof File)) {
      return NextResponse.json({ error: "File is required" }, { status: 400 });
    }

    if (!isAllowedEvidenceMimeType(file.type)) {
      return NextResponse.json(
        {
          error:
            "Unsupported file type. Allowed: PDF, JPG, PNG, WEBP, plain text.",
        },
        { status: 400 }
      );
    }

    if (file.size <= 0 || file.size > MAX_EVIDENCE_FILE_SIZE_BYTES) {
      return NextResponse.json(
        {
          error: `File size must be between 1 byte and ${Math.round(
            MAX_EVIDENCE_FILE_SIZE_BYTES / (1024 * 1024)
          )}MB.`,
        },
        { status: 400 }
      );
    }

    if (description && description.length > 500) {
      return NextResponse.json(
        { error: "Description must not exceed 500 characters." },
        { status: 400 }
      );
    }

    const buffer = Buffer.from(await file.arrayBuffer());
    const fileHash = crypto.createHash("sha256").update(buffer).digest("hex");

    const uploaded = await uploadEvidenceFile({
      buffer,
      disputeId: dispute.id,
      userId: session.user.id,
      originalName: file.name || "evidence.bin",
      mimeType: file.type,
    });

    const evidence = await db.evidence.create({
      data: {
        disputeId: dispute.id,
        uploadedById: session.user.id,
        fileUrl: uploaded.fileUrl,
        fileHash,
        fileType: file.type,
        fileName: (file.name || "evidence").slice(0, 200),
        description,
      },
      include: {
        uploadedBy: { select: { id: true, name: true, email: true } },
      },
    });

    return NextResponse.json(
      {
        message: "Evidence uploaded",
        evidence: {
          ...evidence,
          downloadUrl: `/api/disputes/${dispute.id}/evidence/${evidence.id}/download`,
        },
      },
      { status: 201 }
    );
  } catch (error) {
    logger.error("Upload dispute evidence error", {
      error: error instanceof Error ? error.message : "unknown",
    });
    return NextResponse.json(
      { error: "Failed to upload evidence" },
      { status: 500 }
    );
  }
}
