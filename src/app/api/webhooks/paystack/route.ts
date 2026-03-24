/**
 * POST /api/webhooks/paystack - Paystack webhook handler
 *
 * Handles payment confirmation and transfer events.
 */

import { NextRequest, NextResponse } from "next/server";
import { verifyWebhookSignature } from "@/lib/payments";
import { logger } from "@/lib/logger";
import { sendOpsAlert } from "@/lib/ops-alert";
import {
  markEscrowFunded,
  markRefundCompleted,
  markRefundFailed,
  settleEscrowFromTransferWebhook,
  markPayoutFailed,
} from "@/lib/escrow-engine";

export async function POST(req: NextRequest) {
  try {
    const body = await req.text();
    const signature = req.headers.get("x-paystack-signature");

    if (!signature) {
      return NextResponse.json({ error: "Missing signature" }, { status: 400 });
    }

    if (!verifyWebhookSignature(body, signature)) {
      return NextResponse.json({ error: "Invalid signature" }, { status: 401 });
    }

    const event = JSON.parse(body);

    if (event.event === "charge.success") {
      const { reference, id: externalId } = event.data;

      try {
        await markEscrowFunded(reference, String(externalId));
        logger.info("Escrow funded via webhook", { reference });
      } catch (error) {
        logger.error("charge.success processing failed", {
          reference,
          error: error instanceof Error ? error.message : "unknown",
        });
        await sendOpsAlert({
          event: "webhook.paystack.charge_success.failed",
          severity: "warning",
          message: "Paystack charge.success webhook processing failed.",
          context: {
            reference,
            error: error instanceof Error ? error.message : "unknown",
          },
        });
      }
    }

    if (event.event === "transfer.success") {
      const transferRef = event.data.reference;
      try {
        await settleEscrowFromTransferWebhook(transferRef);
        logger.info("Payout successful", { transferRef });
      } catch (error) {
        logger.error("transfer.success processing failed", {
          transferRef,
          error: error instanceof Error ? error.message : "unknown",
        });
        await sendOpsAlert({
          event: "webhook.paystack.transfer_success.failed",
          severity: "critical",
          message: "Paystack transfer.success webhook processing failed.",
          context: {
            transferRef,
            error: error instanceof Error ? error.message : "unknown",
          },
        });
      }
    }

    if (event.event === "transfer.failed") {
      const transferRef = event.data.reference;
      try {
        await markPayoutFailed(transferRef, event.data.status || "Transfer failed");
        logger.warn("Payout failed", {
          transferRef,
          status: event.data.status || "Transfer failed",
        });
      } catch (error) {
        logger.error("transfer.failed processing failed", {
          transferRef,
          error: error instanceof Error ? error.message : "unknown",
        });
      }
    }

    if (event.event === "refund.processed" || event.event === "refund.success") {
      const refundRef =
        event.data.reference ||
        event.data.refund_reference ||
        event.data.transaction_reference;

      if (refundRef) {
        try {
          await markRefundCompleted(refundRef, "Refund confirmed by webhook");
          logger.info("Refund successful", { refundRef });
        } catch (error) {
          logger.error("refund.success processing failed", {
            refundRef,
            error: error instanceof Error ? error.message : "unknown",
          });
          await sendOpsAlert({
            event: "webhook.paystack.refund_success.failed",
            severity: "warning",
            message: "Paystack refund.success webhook processing failed.",
            context: {
              refundRef,
              error: error instanceof Error ? error.message : "unknown",
            },
          });
        }
      }
    }

    if (event.event === "refund.failed") {
      const refundRef =
        event.data.reference ||
        event.data.refund_reference ||
        event.data.transaction_reference;

      if (refundRef) {
        try {
          await markRefundFailed(refundRef, event.data.status || "Refund failed");
          logger.warn("Refund failed", {
            refundRef,
            status: event.data.status || "Refund failed",
          });
        } catch (error) {
          logger.error("refund.failed processing failed", {
            refundRef,
            error: error instanceof Error ? error.message : "unknown",
          });
        }
      }
    }

    return NextResponse.json({ received: true });
  } catch (error) {
    logger.error("Webhook request handling error", {
      error: error instanceof Error ? error.message : "unknown",
    });
    await sendOpsAlert({
      event: "webhook.paystack.request.failed",
      severity: "critical",
      message: "Unhandled Paystack webhook error.",
      context: {
        error: error instanceof Error ? error.message : "unknown",
      },
    });
    return NextResponse.json({ received: true });
  }
}
