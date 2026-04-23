/**
 * POST /api/webhooks/paystack - Paystack webhook handler
 *
 * Handles payment confirmation and transfer events.
 */

import crypto from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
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

function getEventId(event: { data?: Record<string, unknown> }) {
  const rawId = event?.data?.id;
  if (typeof rawId === "string" || typeof rawId === "number") {
    return String(rawId);
  }
  return undefined;
}

function getEventReference(event: { data?: Record<string, unknown> }) {
  const data = event?.data || {};
  const referenceCandidates = [
    data.reference,
    data.refund_reference,
    data.transaction_reference,
    data.transfer_code,
  ];
  for (const candidate of referenceCandidates) {
    if (typeof candidate === "string" && candidate.trim().length > 0) {
      return candidate.trim();
    }
  }
  return undefined;
}

async function registerWebhookEvent(params: {
  eventType: string;
  event: Record<string, unknown>;
  rawBody: string;
}) {
  const eventId = getEventId(params.event as { data?: Record<string, unknown> });
  const eventReference = getEventReference(
    params.event as { data?: Record<string, unknown> }
  );
  const bodyHash = crypto.createHash("sha256").update(params.rawBody).digest("hex");
  const dedupeKey = `paystack:${params.eventType}:${
    eventId ? `id:${eventId}` : eventReference ? `ref:${eventReference}` : `body:${bodyHash}`
  }`;

  try {
    const record = await db.providerWebhookEvent.create({
      data: {
        provider: "paystack",
        dedupeKey,
        eventType: params.eventType,
        eventId,
        eventReference,
        payload: params.event as Prisma.InputJsonValue,
      },
      select: { id: true },
    });

    return {
      duplicate: false,
      recordId: record.id,
      dedupeKey,
    };
  } catch (error) {
    const duplicate =
      (error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === "P2002") ||
      (typeof error === "object" &&
        error !== null &&
        "code" in error &&
        (error as { code?: string }).code === "P2002");
    if (duplicate) {
      return {
        duplicate: true,
        recordId: null,
        dedupeKey,
      };
    }
    throw error;
  }
}

export async function POST(req: NextRequest) {
  let providerEventRecordId: string | null = null;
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
    const registration = await registerWebhookEvent({
      eventType: String(event.event || "unknown"),
      event,
      rawBody: body,
    });

    if (registration.duplicate) {
      logger.info("Skipping duplicate Paystack webhook event", {
        dedupeKey: registration.dedupeKey,
      });
      return NextResponse.json({ received: true, duplicate: true });
    }

    providerEventRecordId = registration.recordId;
    const processingErrors: string[] = [];

    if (event.event === "charge.success") {
      const { reference, id: externalId, amount: paidAmount } = event.data;
      const paidAmountKobo =
        typeof paidAmount === "number" && Number.isFinite(paidAmount)
          ? BigInt(Math.round(paidAmount))
          : undefined;

      try {
        await markEscrowFunded(reference, String(externalId), {
          paidAmountKobo,
        });
        logger.info("Escrow funded via webhook", { reference });
      } catch (error) {
        logger.error("charge.success processing failed", {
          reference,
          error: error instanceof Error ? error.message : "unknown",
        });
        processingErrors.push(
          `charge.success:${error instanceof Error ? error.message : "unknown"}`
        );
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
        processingErrors.push(
          `transfer.success:${error instanceof Error ? error.message : "unknown"}`
        );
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
        processingErrors.push(
          `transfer.failed:${error instanceof Error ? error.message : "unknown"}`
        );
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
          processingErrors.push(
            `refund.success:${error instanceof Error ? error.message : "unknown"}`
          );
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
          processingErrors.push(
            `refund.failed:${error instanceof Error ? error.message : "unknown"}`
          );
        }
      }
    }

    if (providerEventRecordId) {
      await db.providerWebhookEvent.update({
        where: { id: providerEventRecordId },
        data: {
          status: processingErrors.length === 0 ? "PROCESSED" : "FAILED",
          processedAt: new Date(),
          lastError: processingErrors.length > 0 ? processingErrors.join(" | ") : null,
        },
      });
    }

    if (processingErrors.length > 0) {
      return NextResponse.json({ received: false }, { status: 500 });
    }

    return NextResponse.json({ received: true });
  } catch (error) {
    if (providerEventRecordId) {
      await db.providerWebhookEvent
        .update({
          where: { id: providerEventRecordId },
          data: {
            status: "FAILED",
            lastError: error instanceof Error ? error.message : "unknown",
            processedAt: new Date(),
          },
        })
        .catch(() => undefined);
    }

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
    return NextResponse.json({ received: false }, { status: 500 });
  }
}
