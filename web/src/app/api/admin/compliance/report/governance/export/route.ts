import { NextRequest, NextResponse } from "next/server";
import {
  buildChecksum,
  buildGovernanceExportPdfLines,
  computeGovernanceConfidence,
  formatDocumentDateTime,
  hashGovernanceReason,
  labelize,
  sanitizeExportFileName,
  type GovernanceExportData,
} from "@/lib/document-exports";
import { db } from "@/lib/db";
import { renderMinimalPdf } from "@/lib/evidence-integrity";
import { logger } from "@/lib/logger";
import { hasAdminPermission } from "@/lib/rbac";
import { getRequestUser } from "@/lib/request-user";

export const runtime = "nodejs";

export async function GET(req: NextRequest) {
  try {
    const requestUser = await getRequestUser(req);
    if (!requestUser?.id) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    if (!hasAdminPermission(requestUser.role, "AUDIT_READ")) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const searchParams = new URL(req.url).searchParams;
    const rawLookback = Number.parseInt(searchParams.get("lookbackHours") || "24", 10);
    const lookbackHours = Number.isFinite(rawLookback)
      ? Math.min(Math.max(rawLookback, 1), 24 * 7)
      : 24;

    const now = new Date();
    const since = new Date(now.getTime() - lookbackHours * 60 * 60 * 1000);

    const [logs, totalLogs, openIncidents] = await Promise.all([
      db.adminAuditLog.findMany({
        where: { createdAt: { gte: since } },
        orderBy: { createdAt: "desc" },
        take: 200,
        include: {
          actor: {
            select: {
              id: true,
              name: true,
              email: true,
            },
          },
        },
      }),
      db.adminAuditLog.count({ where: { createdAt: { gte: since } } }),
      db.opsIncident.count({
        where: {
          status: {
            in: ["OPEN", "ACKNOWLEDGED", "ASSIGNED", "ESCALATED"],
          },
        },
      }),
    ]);

    const healthState = openIncidents > 0 ? "WATCH_REQUIRED" : "OPTIMAL_STABLE";
    const confidence = computeGovernanceConfidence(logs.length, openIncidents);
    const docId = `SD-GOV-${now.getUTCFullYear()}-${buildChecksum(now.toISOString()).slice(0, 6).toUpperCase()}`;

    const structuredLogs = logs.map((log) => {
      const actorId = log.actorId || "SYSTEM";
      const actorLabel = log.actor?.name || log.actor?.email || actorId;
      const reasonHash = hashGovernanceReason({
        action: log.action,
        targetType: log.targetType,
        targetId: log.targetId,
        createdAtIso: log.createdAt.toISOString(),
      });

      return {
        id: log.id,
        timestamp: formatDocumentDateTime(log.createdAt),
        actorId,
        actorLabel,
        action: labelize(log.action),
        target: `${log.targetId || log.targetType || "INTERNAL"} | ${log.ipAddress || "Internal"}`,
        reasonHash,
      };
    });

    const payload: GovernanceExportData = {
      docId,
      generatedAt: formatDocumentDateTime(now),
      lookbackHours,
      actor: requestUser.email || requestUser.id,
      healthState,
      openIncidents,
      totalLogs,
      confidence,
      checksum: buildChecksum(
        [
          requestUser.id,
          now.toISOString(),
          structuredLogs.map((entry) => `${entry.id}:${entry.timestamp}`).join("|"),
        ].join(":"),
      ),
      logs: structuredLogs,
    };

    const format = (searchParams.get("format") || "pdf").toLowerCase();
    if (format !== "pdf" && format !== "json") {
      return NextResponse.json({ error: "format must be pdf or json" }, { status: 400 });
    }

    const safeBase = sanitizeExportFileName(
      `${docId}-governance-extract-${now.toISOString().slice(0, 10)}`,
    );

    if (format === "json") {
      return new NextResponse(JSON.stringify(payload, null, 2), {
        headers: {
          "content-type": "application/json; charset=utf-8",
          "content-disposition": `attachment; filename="${safeBase}.json"`,
        },
      });
    }

    const pdf = renderMinimalPdf(buildGovernanceExportPdfLines(payload));
    return new NextResponse(pdf, {
      headers: {
        "content-type": "application/pdf",
        "content-disposition": `attachment; filename="${safeBase}.pdf"`,
      },
    });
  } catch (error) {
    logger.error("Governance export error", {
      error: error instanceof Error ? error.message : "unknown",
    });
    return NextResponse.json({ error: "Failed to export governance report" }, { status: 500 });
  }
}
