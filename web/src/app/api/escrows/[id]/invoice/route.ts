import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { buildEscrowInvoiceData, buildEscrowInvoicePdfLines } from "@/lib/escrow-invoice";
import { renderMinimalPdf } from "@/lib/evidence-integrity";
import { logger } from "@/lib/logger";
import { hasAdminPermission } from "@/lib/rbac";
import { getRequestUser } from "@/lib/request-user";

export const runtime = "nodejs";

function sanitizeFileName(value: string) {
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
    const isAdmin = hasAdminPermission(user.role, "ESCROW_GLOBAL_READ");

    const escrow = await db.escrow.findUnique({
      where: { id },
      include: {
        buyer: { select: { id: true, name: true, email: true } },
        seller: { select: { id: true, name: true, email: true } },
        transactions: {
          include: { user: { select: { id: true, name: true, email: true } } },
          orderBy: { createdAt: "desc" },
        },
      },
    });
    if (!escrow) {
      return NextResponse.json({ error: "Escrow not found" }, { status: 404 });
    }

    const isAllowed =
      escrow.buyerId === user.id || escrow.sellerId === user.id || isAdmin;
    if (!isAllowed) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const format = (new URL(req.url).searchParams.get("format") || "pdf").toLowerCase();
    if (format !== "pdf" && format !== "json") {
      return NextResponse.json({ error: "format must be pdf or json" }, { status: 400 });
    }

    const invoice = buildEscrowInvoiceData(escrow);
    const safeBase = sanitizeFileName(
      `${invoice.reference.replace("#", "")}-invoice-${new Date().toISOString().slice(0, 10)}`
    );

    if (format === "json") {
      return new NextResponse(JSON.stringify(invoice, null, 2), {
        headers: {
          "content-type": "application/json; charset=utf-8",
          "content-disposition": `attachment; filename="${safeBase}.json"`,
        },
      });
    }

    const pdf = renderMinimalPdf(buildEscrowInvoicePdfLines(invoice));
    return new NextResponse(pdf, {
      headers: {
        "content-type": "application/pdf",
        "content-disposition": `attachment; filename="${safeBase}.pdf"`,
      },
    });
  } catch (error) {
    logger.error("Escrow invoice export error", {
      error: error instanceof Error ? error.message : "unknown",
    });
    return NextResponse.json({ error: "Failed to generate escrow invoice" }, { status: 500 });
  }
}
