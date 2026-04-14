import crypto from "crypto";
import { EscrowStatus, Prisma } from "@prisma/client";
import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import {
  getDisputeEvidenceTypeCodes,
  getEvidenceCaptureStageCodes,
  isEvidenceCaptureStageCode,
} from "@/lib/dispute-evidence";
import {
  getAllowedEvidenceTypeCodes,
} from "@/lib/dispute-policy";
import {
  isAllowedEvidenceMimeType,
  maxEvidenceFileSizeForMimeType,
  MAX_STAGE_EVIDENCE_FILES_PER_ESCROW,
} from "@/lib/evidence-config";
import {
  issueEvidenceUploadReceipt,
  validateEvidenceMetadataIntegrity,
} from "@/lib/evidence-integrity";
import { uploadEvidenceFile } from "@/lib/evidence-storage";
import { logger } from "@/lib/logger";
import { hasAdminPermission } from "@/lib/rbac";
import { processPendingVisionAnalyses, requeueEscrowVisionAnalyses } from "@/lib/vision";

const WRITABLE_ESCROW_STATUSES = new Set<EscrowStatus>([
  "FUNDED",
  "DELIVERED",
  "DISPUTED",
  "COMPLETED",
  "RESOLVED_RELEASE",
  "RESOLVED_REFUND",
  "SETTLED",
  "REFUNDED",
]);

function canAccessEscrow(params: {
  userId: string;
  role?: string;
  buyerId: string;
  sellerId: string;
}) {
  return (
    hasAdminPermission(params.role, "ESCROW_GLOBAL_READ") ||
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
    const escrow = await db.escrow.findUnique({
      where: { id },
      select: {
        id: true,
        buyerId: true,
        sellerId: true,
        stageEvidence: {
          include: {
            uploadedBy: { select: { id: true, name: true, email: true } },
          },
          orderBy: { createdAt: "desc" },
          take: 200,
        },
      },
    });
    if (!escrow) {
      return NextResponse.json({ error: "Escrow not found" }, { status: 404 });
    }
    if (
      !canAccessEscrow({
        userId: session.user.id,
        role: session.user.role,
        buyerId: escrow.buyerId,
        sellerId: escrow.sellerId,
      })
    ) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    return NextResponse.json({ evidence: escrow.stageEvidence });
  } catch (error) {
    logger.error("List escrow stage evidence error", {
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
    const escrow = await db.escrow.findUnique({
      where: { id },
      select: {
        id: true,
        status: true,
        buyerId: true,
        sellerId: true,
      },
    });
    if (!escrow) {
      return NextResponse.json({ error: "Escrow not found" }, { status: 404 });
    }

    const isAdmin = hasAdminPermission(session.user.role, "ESCROW_GLOBAL_READ");
    if (
      !canAccessEscrow({
        userId: session.user.id,
        role: session.user.role,
        buyerId: escrow.buyerId,
        sellerId: escrow.sellerId,
      })
    ) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }
    if (!isAdmin && !WRITABLE_ESCROW_STATUSES.has(escrow.status)) {
      return NextResponse.json(
        { error: "Escrow stage evidence cannot be uploaded at this escrow status." },
        { status: 400 }
      );
    }

    const currentCount = await db.escrowEvidence.count({
      where: { escrowId: escrow.id },
    });
    if (currentCount >= MAX_STAGE_EVIDENCE_FILES_PER_ESCROW) {
      return NextResponse.json(
        {
          error: `Maximum escrow evidence files reached (${MAX_STAGE_EVIDENCE_FILES_PER_ESCROW})`,
        },
        { status: 400 }
      );
    }

    const formData = await req.formData();
    const file = formData.get("file");
    const evidenceTypeRaw = formData.get("evidenceType");
    const evidenceType =
      typeof evidenceTypeRaw === "string" ? evidenceTypeRaw.trim().toUpperCase() : "";
    const descriptionRaw = formData.get("description");
    const description =
      typeof descriptionRaw === "string" ? descriptionRaw.trim() : undefined;
    const captureStageRaw = formData.get("captureStage");
    const captureStageCandidate =
      typeof captureStageRaw === "string" ? captureStageRaw.trim().toUpperCase() : "PRE_SHIPMENT";
    const captureStage = isEvidenceCaptureStageCode(captureStageCandidate)
      ? captureStageCandidate
      : null;
    const capturedAtRaw = formData.get("capturedAt");
    const capturedAtCandidate =
      typeof capturedAtRaw === "string" && capturedAtRaw.trim().length > 0
        ? new Date(capturedAtRaw.trim())
        : null;
    const captureContextRaw = formData.get("captureContext");
    let captureContext: Record<string, unknown> | undefined;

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
    if (description && description.length > 500) {
      return NextResponse.json(
        { error: "Description must not exceed 500 characters." },
        { status: 400 }
      );
    }
    if (!captureStage) {
      return NextResponse.json(
        {
          error: `captureStage must be one of: ${getEvidenceCaptureStageCodes().join(", ")}`,
        },
        { status: 400 }
      );
    }
    if (capturedAtCandidate && Number.isNaN(capturedAtCandidate.getTime())) {
      return NextResponse.json(
        { error: "capturedAt must be a valid ISO-8601 datetime." },
        { status: 400 }
      );
    }
    if (typeof captureContextRaw === "string" && captureContextRaw.trim().length > 0) {
      try {
        const parsed = JSON.parse(captureContextRaw);
        if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
          return NextResponse.json(
            { error: "captureContext must be a JSON object." },
            { status: 400 }
          );
        }
        captureContext = parsed as Record<string, unknown>;
      } catch {
        return NextResponse.json(
          { error: "captureContext must be a valid JSON string." },
          { status: 400 }
        );
      }
    }
    const metadataIntegrity = validateEvidenceMetadataIntegrity({
      fileType: file.type,
      captureStage,
      capturedAt: capturedAtCandidate,
      captureContext,
    });
    if (!metadataIntegrity.ok) {
      return NextResponse.json(
        { error: metadataIntegrity.error || "Evidence metadata integrity validation failed." },
        { status: 400 }
      );
    }

    const allowedEvidenceTypes = Array.from(
      new Set([...getDisputeEvidenceTypeCodes(), ...getAllowedEvidenceTypeCodes()])
    );
    if (evidenceType && !allowedEvidenceTypes.includes(evidenceType)) {
      return NextResponse.json(
        {
          error: `Invalid evidenceType. Allowed values: ${allowedEvidenceTypes.join(", ")}`,
        },
        { status: 400 }
      );
    }

    const buffer = Buffer.from(await file.arrayBuffer());
    const fileHash = crypto.createHash("sha256").update(buffer).digest("hex");
    const uploaded = await uploadEvidenceFile({
      buffer,
      disputeId: escrow.id,
      userId: session.user.id,
      originalName: file.name || "stage-evidence.bin",
      mimeType: file.type,
    });

    const evidence = await db.escrowEvidence.create({
      data: {
        escrowId: escrow.id,
        uploadedById: session.user.id,
        fileUrl: uploaded.fileUrl,
        fileHash,
        fileType: file.type,
        evidenceType: evidenceType || undefined,
        captureStage,
        capturedAt: capturedAtCandidate || undefined,
        captureContext: captureContext as Prisma.InputJsonValue | undefined,
        fileName: (file.name || "stage-evidence").slice(0, 200),
        description,
      },
      include: {
        uploadedBy: { select: { id: true, name: true, email: true } },
      },
    });
    const receipt = await issueEvidenceUploadReceipt({
      type: "ESCROW_STAGE_EVIDENCE",
      targetRecordId: evidence.id,
      escrowId: escrow.id,
      uploadedById: session.user.id,
      fileName: evidence.fileName,
      fileType: evidence.fileType,
      fileSize: file.size,
      fileHash,
      captureStage,
      capturedAt: capturedAtCandidate || undefined,
      captureContext,
      requestId: req.headers.get("x-request-id"),
    });

    // Stage evidence changes dispute comparators; re-queue open disputes for fresh synthesis.
    const requeued = await requeueEscrowVisionAnalyses(escrow.id);
    if (requeued.disputes > 0) {
      await processPendingVisionAnalyses({ limit: 60 });
    }

    return NextResponse.json(
      {
        message: "Escrow stage evidence uploaded",
        evidence,
        receipt,
        metadataWarnings: metadataIntegrity.warnings,
      },
      { status: 201 }
    );
  } catch (error) {
    logger.error("Upload escrow stage evidence error", {
      error: error instanceof Error ? error.message : "unknown",
    });
    return NextResponse.json(
      { error: "Failed to upload stage evidence" },
      { status: 500 }
    );
  }
}
