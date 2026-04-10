import { NextRequest, NextResponse } from "next/server";
import {
  applyKycVerificationResult,
  normalizeKycWebhookPayload,
  verifyKycWebhookSignature,
} from "@/lib/kyc-flow";
import { logger } from "@/lib/logger";

export async function POST(req: NextRequest) {
  try {
    const body = await req.text();
    const signature =
      req.headers.get("x-kyc-signature") ||
      req.headers.get("x-provider-signature") ||
      req.headers.get("x-dojah-signature");

    if (!verifyKycWebhookSignature(body, signature)) {
      return NextResponse.json({ error: "Invalid signature" }, { status: 401 });
    }

    const raw = JSON.parse(body) as Record<string, unknown>;
    const normalized = normalizeKycWebhookPayload(raw);

    if (!normalized.sessionId || !normalized.status) {
      return NextResponse.json(
        { error: "Invalid payload: sessionId and status are required." },
        { status: 400 }
      );
    }

    const result = await applyKycVerificationResult({
      sessionId: normalized.sessionId,
      userId: normalized.userId,
      providerStatus: normalized.status,
      provider: normalized.provider,
      reason: normalized.reason,
      raw: normalized.raw,
    });

    return NextResponse.json({
      received: true,
      userId: result.userId,
      kycStatus: result.kycStatus,
    });
  } catch (error) {
    logger.error("KYC webhook processing failed", {
      error: error instanceof Error ? error.message : "unknown",
    });
    return NextResponse.json({ received: false }, { status: 500 });
  }
}
