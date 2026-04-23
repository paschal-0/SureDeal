import { NextRequest, NextResponse } from "next/server";
import {
  buildChecksum,
  buildDisputeOutcome,
  buildDisputeReportPdfLines,
  formatAmount,
  formatDocumentDateTime,
  labelize,
  sanitizeExportFileName,
  type DisputeReportData,
} from "@/lib/document-exports";
import { db } from "@/lib/db";
import { renderMinimalPdf } from "@/lib/evidence-integrity";
import { logger } from "@/lib/logger";
import { hasAdminPermission } from "@/lib/rbac";
import { getRequestUser } from "@/lib/request-user";

export const runtime = "nodejs";

function capitalizeSentence(value: string) {
  if (!value) return value;
  return value.charAt(0).toUpperCase() + value.slice(1);
}

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const requestUser = await getRequestUser(req);
    if (!requestUser?.id) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { id } = await params;
    const dispute = await db.dispute.findUnique({
      where: { id },
      include: {
        openedBy: { select: { id: true, name: true, email: true } },
        assignedAdmin: { select: { id: true, name: true, email: true } },
        escrow: {
          select: {
            id: true,
            title: true,
            amount: true,
            currency: true,
            status: true,
            buyerId: true,
            sellerId: true,
            buyer: { select: { id: true, name: true, email: true } },
            seller: { select: { id: true, name: true, email: true } },
          },
        },
        evidence: {
          select: {
            id: true,
            fileName: true,
            fileType: true,
            createdAt: true,
            visionAnalysis: {
              select: {
                status: true,
                damageScore: true,
                tamperScore: true,
              },
            },
          },
          orderBy: { createdAt: "asc" },
          take: 40,
        },
        visionSummary: {
          select: {
            summary: true,
          },
        },
      },
    });

    if (!dispute) {
      return NextResponse.json({ error: "Dispute not found" }, { status: 404 });
    }

    const isAdmin = hasAdminPermission(requestUser.role, "DISPUTE_MANAGE");
    const canAccess =
      isAdmin ||
      dispute.openedById === requestUser.id ||
      dispute.escrow.buyerId === requestUser.id ||
      dispute.escrow.sellerId === requestUser.id;

    if (!canAccess) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const outcome = buildDisputeOutcome({
      status: dispute.status,
      adminDecision: dispute.adminDecision,
      reason: dispute.reason,
    });

    const counterpartyLabel =
      dispute.openedById === dispute.escrow.buyerId
        ? dispute.escrow.seller.name || dispute.escrow.seller.email || "Seller"
        : dispute.escrow.buyer.name || dispute.escrow.buyer.email || "Buyer";

    const rationale =
      dispute.adminNotes?.trim() ||
      dispute.visionSummary?.summary?.trim() ||
      `Decision references submitted evidence and timeline checks. Original statement: ${dispute.description}`;

    const evidenceUploadedAt =
      dispute.evidence.length > 0
        ? dispute.evidence[dispute.evidence.length - 1]?.createdAt
        : dispute.lastPartyResponseAt;

    const timeline = [
      {
        label: "Dispute Opened",
        at: formatDocumentDateTime(dispute.createdAt),
      },
      {
        label: dispute.evidence.length > 0 ? "Evidence Received" : "Under Review",
        at: formatDocumentDateTime(evidenceUploadedAt || dispute.updatedAt),
      },
      {
        label:
          dispute.status === "RESOLVED_BUYER" ||
          dispute.status === "RESOLVED_SELLER" ||
          dispute.status === "CLOSED"
            ? "Final Verdict"
            : "Decision Pending",
        at: formatDocumentDateTime(dispute.resolvedAt || dispute.updatedAt),
      },
    ];

    const docId = `SD-RES-${dispute.id.slice(0, 8).toUpperCase()}`;
    const report: DisputeReportData = {
      docId,
      generatedAt: formatDocumentDateTime(new Date()),
      disputeId: dispute.id,
      status: labelize(dispute.status),
      reason: capitalizeSentence(labelize(dispute.reason).toLowerCase()),
      outcome: outcome.outcome,
      summary: outcome.summary,
      escrow: {
        id: dispute.escrow.id,
        title: dispute.escrow.title,
        amount: formatAmount(dispute.escrow.amount, dispute.escrow.currency),
        status: labelize(dispute.escrow.status),
      },
      parties: {
        openedBy: dispute.openedBy.name || dispute.openedBy.email || "Disputing User",
        counterparty: counterpartyLabel,
        assignedAdmin:
          dispute.assignedAdmin?.name || dispute.assignedAdmin?.email || "System Audit",
      },
      rationale,
      evidence: dispute.evidence.map((item) => ({
        id: item.id,
        fileName: item.fileName,
        fileType: item.fileType,
        uploadedAt: formatDocumentDateTime(item.createdAt),
        cvStatus: item.visionAnalysis?.status || null,
        damageScore: item.visionAnalysis?.damageScore ?? null,
        tamperScore: item.visionAnalysis?.tamperScore ?? null,
      })),
      timeline,
      checksum: buildChecksum(
        [
          dispute.id,
          dispute.status,
          dispute.adminDecision || "NA",
          dispute.updatedAt.toISOString(),
          dispute.evidence.map((item) => item.id).join(","),
        ].join(":"),
      ),
    };

    const format = (new URL(req.url).searchParams.get("format") || "pdf").toLowerCase();
    if (format !== "pdf" && format !== "json") {
      return NextResponse.json({ error: "format must be pdf or json" }, { status: 400 });
    }

    const safeBase = sanitizeExportFileName(
      `${docId}-dispute-report-${new Date().toISOString().slice(0, 10)}`
    );

    if (format === "json") {
      return new NextResponse(JSON.stringify(report, null, 2), {
        headers: {
          "content-type": "application/json; charset=utf-8",
          "content-disposition": `attachment; filename="${safeBase}.json"`,
        },
      });
    }

    const pdf = renderMinimalPdf(buildDisputeReportPdfLines(report));
    return new NextResponse(pdf, {
      headers: {
        "content-type": "application/pdf",
        "content-disposition": `attachment; filename="${safeBase}.pdf"`,
      },
    });
  } catch (error) {
    logger.error("Dispute report export error", {
      error: error instanceof Error ? error.message : "unknown",
    });
    return NextResponse.json({ error: "Failed to export dispute report" }, { status: 500 });
  }
}
