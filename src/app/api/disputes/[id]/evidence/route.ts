import crypto from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { DisputeStatus, Prisma } from "@prisma/client";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import {
  getDisputeEvidenceTypeCodes,
  getEvidenceCaptureStageCodes,
  isEvidenceCaptureStageCode,
} from "@/lib/dispute-evidence";
import {
  getAllowedEvidenceTypeCodes,
  scoreEvidenceCompleteness,
} from "@/lib/dispute-policy";
import {
  isAllowedEvidenceMimeType,
  maxEvidenceFileSizeForMimeType,
  MAX_EVIDENCE_FILES_PER_DISPUTE,
} from "@/lib/evidence-config";
import {
  issueEvidenceUploadReceipt,
  validateEvidenceMetadataIntegrity,
} from "@/lib/evidence-integrity";
import { uploadEvidenceFile } from "@/lib/evidence-storage";
import { logger } from "@/lib/logger";
import { hasAdminPermission } from "@/lib/rbac";
import { processDisputeVisionAnalyses, queueEvidenceVisionAnalysis } from "@/lib/vision";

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
            visionAnalysis: true,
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
    const evidenceTypeRaw = formData.get("evidenceType");
    const evidenceType =
      typeof evidenceTypeRaw === "string" ? evidenceTypeRaw.trim().toUpperCase() : "";
    const descriptionRaw = formData.get("description");
    const description =
      typeof descriptionRaw === "string" ? descriptionRaw.trim() : undefined;
    const captureStageRaw = formData.get("captureStage");
    const captureStageCandidate =
      typeof captureStageRaw === "string" ? captureStageRaw.trim().toUpperCase() : "DISPUTE";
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
    if (!evidenceType || !allowedEvidenceTypes.includes(evidenceType)) {
      return NextResponse.json(
        {
          error: `Evidence type is required. Allowed values: ${allowedEvidenceTypes.join(
            ", "
          )}`,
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
        evidenceType,
        captureStage,
        capturedAt: capturedAtCandidate || undefined,
        captureContext: captureContext as Prisma.InputJsonValue | undefined,
        fileName: (file.name || "evidence").slice(0, 200),
        description,
      },
      include: {
        uploadedBy: { select: { id: true, name: true, email: true } },
      },
    });
    const receipt = await issueEvidenceUploadReceipt({
      type: "DISPUTE_EVIDENCE",
      targetRecordId: evidence.id,
      disputeId: dispute.id,
      escrowId: dispute.escrowId,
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

    const evidenceRows = await db.evidence.findMany({
      where: { disputeId: dispute.id },
      select: { evidenceType: true, fileType: true },
    });

    const normalizedEvidenceTypes = evidenceRows.map((row) => {
      if (row.evidenceType && row.evidenceType.trim().length > 0) {
        return row.evidenceType.trim().toUpperCase();
      }
      return row.fileType.startsWith("image/") ? "SUPPORTING_MEDIA" : "ORDER_PROOF";
    });

    const evidenceQuality = scoreEvidenceCompleteness({
      reason: dispute.reason,
      uploadedEvidenceTypes: normalizedEvidenceTypes,
    });

    const previousMetadata =
      dispute.metadata &&
      typeof dispute.metadata === "object" &&
      !Array.isArray(dispute.metadata)
        ? (dispute.metadata as Record<string, unknown>)
        : {};
    const previousChecklist =
      previousMetadata.auditChecklist &&
      typeof previousMetadata.auditChecklist === "object" &&
      !Array.isArray(previousMetadata.auditChecklist)
        ? (previousMetadata.auditChecklist as Record<string, unknown>)
        : {};

    const isAdminActor = hasAdminPermission(session.user.role, "DISPUTE_MANAGE");
    await db.dispute.update({
      where: { id: dispute.id },
      data: {
        evidenceScore: evidenceQuality.score,
        lastPartyResponseAt: isAdminActor ? dispute.lastPartyResponseAt : new Date(),
        lastAdminResponseAt: isAdminActor ? new Date() : dispute.lastAdminResponseAt,
        metadata: {
          ...previousMetadata,
          evidenceProgress: {
            score: evidenceQuality.score,
            missingRequired: evidenceQuality.missingRequired,
            lastUpdatedAt: new Date().toISOString(),
          },
          vision: {
            status: "PENDING",
            lastQueuedAt: new Date().toISOString(),
          },
          auditChecklist: {
            ...previousChecklist,
            evidenceCollected: evidenceQuality.score >= 100,
          },
        },
      },
    });

    await db.disputeEvent.create({
      data: {
        disputeId: dispute.id,
        actorId: session.user.id,
        eventType: "EVIDENCE_UPLOADED",
        title: "Evidence uploaded",
        detail: `${evidence.fileName} uploaded as ${evidenceType}.`,
        metadata: {
          evidenceId: evidence.id,
          evidenceType,
          captureStage,
          metadataWarnings: metadataIntegrity.warnings,
          receiptId: receipt.receiptId,
          evidenceScore: evidenceQuality.score,
          missingRequired: evidenceQuality.missingRequired,
        },
      },
    });

    await queueEvidenceVisionAnalysis({
      evidenceId: evidence.id,
      disputeId: dispute.id,
    });

    // Best-effort immediate processing for admin visibility; lifecycle handles backlog.
    try {
      await processDisputeVisionAnalyses(dispute.id);
    } catch (visionError) {
      logger.warn("Vision analysis deferred to async processor", {
        disputeId: dispute.id,
        evidenceId: evidence.id,
        error: visionError instanceof Error ? visionError.message : "unknown",
      });
    }

    return NextResponse.json(
      {
        message: "Evidence uploaded",
        evidence: {
          ...evidence,
          downloadUrl: `/api/disputes/${dispute.id}/evidence/${evidence.id}/download`,
        },
        receipt,
        metadataWarnings: metadataIntegrity.warnings,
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
