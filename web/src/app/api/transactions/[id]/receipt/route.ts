import { NextRequest, NextResponse } from "next/server";
import {
  buildChecksum,
  buildTransactionReceiptPdfLines,
  formatAmount,
  formatDocumentDateTime,
  labelize,
  sanitizeExportFileName,
  type TransactionReceiptData,
} from "@/lib/document-exports";
import { db } from "@/lib/db";
import { renderMinimalPdf } from "@/lib/evidence-integrity";
import { logger } from "@/lib/logger";
import { hasAdminPermission } from "@/lib/rbac";
import { getRequestUser } from "@/lib/request-user";

export const runtime = "nodejs";

function resolveCounterparty(params: {
  currentUserId: string;
  transactionUserId: string;
  escrow:
    | {
        buyer: { id: string; name: string | null; email: string | null };
        seller: { id: string; name: string | null; email: string | null };
      }
    | null;
}) {
  if (!params.escrow) return null;

  const actorIsBuyer = params.transactionUserId === params.escrow.buyer.id;
  const actorIsSeller = params.transactionUserId === params.escrow.seller.id;

  if (actorIsBuyer) {
    return {
      id: params.escrow.seller.id,
      name: params.escrow.seller.name || "Seller",
      email: params.escrow.seller.email || "N/A",
    };
  }

  if (actorIsSeller) {
    return {
      id: params.escrow.buyer.id,
      name: params.escrow.buyer.name || "Buyer",
      email: params.escrow.buyer.email || "N/A",
    };
  }

  const viewerIsBuyer = params.currentUserId === params.escrow.buyer.id;
  if (viewerIsBuyer) {
    return {
      id: params.escrow.seller.id,
      name: params.escrow.seller.name || "Seller",
      email: params.escrow.seller.email || "N/A",
    };
  }

  return {
    id: params.escrow.buyer.id,
    name: params.escrow.buyer.name || "Buyer",
    email: params.escrow.buyer.email || "N/A",
  };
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
    const transaction = await db.transaction.findUnique({
      where: { id },
      include: {
        user: { select: { id: true, name: true, email: true } },
        escrow: {
          select: {
            id: true,
            title: true,
            status: true,
            buyerId: true,
            sellerId: true,
            buyer: { select: { id: true, name: true, email: true } },
            seller: { select: { id: true, name: true, email: true } },
          },
        },
      },
    });

    if (!transaction) {
      return NextResponse.json({ error: "Transaction not found" }, { status: 404 });
    }

    const isAdmin = hasAdminPermission(requestUser.role, "TRANSACTION_GLOBAL_READ");
    const isActor = transaction.userId === requestUser.id;
    const isEscrowParty =
      transaction.escrow?.buyerId === requestUser.id ||
      transaction.escrow?.sellerId === requestUser.id;

    if (!isAdmin && !isActor && !isEscrowParty) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const docId = `SD-RCP-${transaction.id.slice(0, 8).toUpperCase()}`;
    const generatedAtIso = new Date().toISOString();
    const receipt: TransactionReceiptData = {
      docId,
      generatedAt: formatDocumentDateTime(generatedAtIso),
      transactionId: transaction.id,
      reference: transaction.reference,
      externalRef: transaction.externalRef,
      type: labelize(transaction.type),
      status: labelize(transaction.status),
      currency: transaction.currency,
      amount: formatAmount(transaction.amount, transaction.currency),
      description: transaction.description || "No description provided.",
      actor: {
        id: transaction.user.id,
        name: transaction.user.name || "Account Holder",
        email: transaction.user.email || "N/A",
      },
      counterparty: resolveCounterparty({
        currentUserId: requestUser.id,
        transactionUserId: transaction.userId,
        escrow: transaction.escrow
          ? {
              buyer: transaction.escrow.buyer,
              seller: transaction.escrow.seller,
            }
          : null,
      }),
      escrow: transaction.escrow
        ? {
            id: transaction.escrow.id,
            title: transaction.escrow.title,
            status: labelize(transaction.escrow.status),
          }
        : null,
      checksum: buildChecksum(
        [
          transaction.id,
          transaction.reference,
          transaction.type,
          transaction.status,
          transaction.amount.toString(),
          transaction.updatedAt.toISOString(),
        ].join(":"),
      ),
    };

    const format = (new URL(req.url).searchParams.get("format") || "pdf").toLowerCase();
    if (format !== "pdf" && format !== "json") {
      return NextResponse.json({ error: "format must be pdf or json" }, { status: 400 });
    }

    const safeBase = sanitizeExportFileName(
      `${docId}-receipt-${transaction.createdAt.toISOString().slice(0, 10)}`
    );

    if (format === "json") {
      return new NextResponse(JSON.stringify(receipt, null, 2), {
        headers: {
          "content-type": "application/json; charset=utf-8",
          "content-disposition": `attachment; filename="${safeBase}.json"`,
        },
      });
    }

    const pdf = renderMinimalPdf(buildTransactionReceiptPdfLines(receipt));
    return new NextResponse(pdf, {
      headers: {
        "content-type": "application/pdf",
        "content-disposition": `attachment; filename="${safeBase}.pdf"`,
      },
    });
  } catch (error) {
    logger.error("Transaction receipt export error", {
      error: error instanceof Error ? error.message : "unknown",
    });
    return NextResponse.json({ error: "Failed to export payment receipt" }, { status: 500 });
  }
}
