import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import {
  buildImmutableTimeline,
  readEvidenceReceiptsByTargetIds,
  receiptTargetId,
  renderMinimalPdf,
} from "@/lib/evidence-integrity";
import { logger } from "@/lib/logger";
import { hasAdminPermission } from "@/lib/rbac";
import { getRequestUser } from "@/lib/request-user";

export const runtime = "nodejs";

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

function sanitizeExportFileName(value: string) {
  return value.replace(/[^a-zA-Z0-9._-]/g, "_");
}

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const user = await getRequestUser(req);
    if (!user?.id) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { id } = await params;
    const requestUrl = new URL(req.url);
    const format = (requestUrl.searchParams.get("format") || "json").toLowerCase();
    if (format !== "json" && format !== "pdf") {
      return NextResponse.json({ error: "format must be json or pdf" }, { status: 400 });
    }

    const dispute = await db.dispute.findUnique({
      where: { id },
      include: {
        escrow: {
          select: {
            id: true,
            title: true,
            status: true,
            buyerId: true,
            sellerId: true,
            stageEvidence: {
              include: {
                uploadedBy: { select: { id: true, name: true, email: true } },
              },
              orderBy: { createdAt: "asc" },
            },
          },
        },
        evidence: {
          include: {
            uploadedBy: { select: { id: true, name: true, email: true } },
          },
          orderBy: { createdAt: "asc" },
        },
        events: {
          select: {
            id: true,
            title: true,
            detail: true,
            eventType: true,
            createdAt: true,
          },
          orderBy: { createdAt: "asc" },
        },
      },
    });
    if (!dispute) {
      return NextResponse.json({ error: "Dispute not found" }, { status: 404 });
    }

    if (
      !canAccessDispute({
        userId: user.id,
        role: user.role,
        buyerId: dispute.escrow.buyerId,
        sellerId: dispute.escrow.sellerId,
      })
    ) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const receiptIds = [
      ...dispute.evidence.map((item) => receiptTargetId("DISPUTE_EVIDENCE", item.id)),
      ...dispute.escrow.stageEvidence.map((item) =>
        receiptTargetId("ESCROW_STAGE_EVIDENCE", item.id)
      ),
    ];
    const receipts = await readEvidenceReceiptsByTargetIds(receiptIds);

    const timelineEntries = [
      ...dispute.escrow.stageEvidence.map((item) => {
        const receipt = receipts.get(receiptTargetId("ESCROW_STAGE_EVIDENCE", item.id));
        return {
          source: "ESCROW_STAGE_EVIDENCE",
          recordId: item.id,
          recordedAtIso: (item.capturedAt || item.createdAt).toISOString(),
          uploadedAtIso: item.createdAt.toISOString(),
          uploadedBy: item.uploadedBy.name || item.uploadedBy.email || item.uploadedBy.id,
          captureStage: item.captureStage,
          fileName: item.fileName,
          fileType: item.fileType,
          fileHash: item.fileHash,
          evidenceType: item.evidenceType,
          receiptId: receipt?.receiptId || null,
          receiptSignature: receipt?.signature || null,
          receiptPayloadHash: receipt?.payloadHash || null,
        };
      }),
      ...dispute.evidence.map((item) => {
        const receipt = receipts.get(receiptTargetId("DISPUTE_EVIDENCE", item.id));
        return {
          source: "DISPUTE_EVIDENCE",
          recordId: item.id,
          recordedAtIso: (item.capturedAt || item.createdAt).toISOString(),
          uploadedAtIso: item.createdAt.toISOString(),
          uploadedBy: item.uploadedBy.name || item.uploadedBy.email || item.uploadedBy.id,
          captureStage: item.captureStage,
          fileName: item.fileName,
          fileType: item.fileType,
          fileHash: item.fileHash,
          evidenceType: item.evidenceType,
          receiptId: receipt?.receiptId || null,
          receiptSignature: receipt?.signature || null,
          receiptPayloadHash: receipt?.payloadHash || null,
        };
      }),
      ...dispute.events.map((event) => ({
        source: "DISPUTE_EVENT",
        recordId: event.id,
        recordedAtIso: event.createdAt.toISOString(),
        uploadedAtIso: event.createdAt.toISOString(),
        uploadedBy: "SYSTEM",
        captureStage: "DISPUTE",
        fileName: event.title,
        fileType: "event/log",
        fileHash: null,
        evidenceType: event.eventType,
        receiptId: null,
        receiptSignature: null,
        receiptPayloadHash: null,
      })),
    ];

    const immutable = buildImmutableTimeline(timelineEntries);
    const exportPayload = {
      exportedAt: new Date().toISOString(),
      dispute: {
        id: dispute.id,
        escrowId: dispute.escrowId,
        escrowTitle: dispute.escrow.title,
        escrowStatus: dispute.escrow.status,
        disputeStatus: dispute.status,
        reason: dispute.reason,
      },
      integrity: {
        algorithm: "sha256-chain-v1",
        entryCount: immutable.entries.length,
        rootHash: immutable.rootHash,
      },
      timeline: immutable.entries,
    };

    const safeBase = sanitizeExportFileName(
      `${dispute.id.slice(0, 8)}-evidence-timeline-${new Date().toISOString().slice(0, 10)}`
    );

    if (format === "json") {
      return new NextResponse(JSON.stringify(exportPayload, null, 2), {
        headers: {
          "content-type": "application/json; charset=utf-8",
          "content-disposition": `attachment; filename="${safeBase}.json"`,
        },
      });
    }

    const pdfLines = [
      `SureDeal Dispute Evidence Timeline`,
      `Dispute: ${dispute.id}`,
      `Escrow: ${dispute.escrow.title} (${dispute.escrowId})`,
      `Exported At: ${exportPayload.exportedAt}`,
      `Integrity Root Hash: ${immutable.rootHash}`,
      `Entries: ${immutable.entries.length}`,
      "------------------------------------------------------------",
      ...immutable.entries.map(
        (entry) =>
          `${entry.recordedAtIso} | ${entry.source} | ${entry.fileName} | hash=${entry.entryHash.slice(0, 16)}...`
      ),
    ];
    const pdf = renderMinimalPdf(pdfLines);
    return new NextResponse(pdf, {
      headers: {
        "content-type": "application/pdf",
        "content-disposition": `attachment; filename="${safeBase}.pdf"`,
      },
    });
  } catch (error) {
    logger.error("Export dispute evidence timeline error", {
      error: error instanceof Error ? error.message : "unknown",
    });
    return NextResponse.json({ error: "Failed to export evidence timeline" }, { status: 500 });
  }
}
