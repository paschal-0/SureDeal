/**
 * POST /api/escrows/[id]/fund — Initialize payment for an escrow
 */

import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { runIdempotentJson } from "@/lib/idempotency";
import { initializePayment } from "@/lib/payments";
import { consumeRateLimit, getRequestIp } from "@/lib/rate-limit";
import { computeEscrowFundingAmountKobo } from "@/lib/escrow-pricing";
import { getRequestUser } from "@/lib/request-user";
import {
    buildRiskBlockedResponse,
    getRiskDecisionHttpStatus,
    runRiskAssessment,
} from "@/lib/risk-engine";

function isValidEmail(value: string) {
    return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
}

function resolveFundingEmail(candidates: Array<string | null | undefined>) {
    for (const candidate of candidates) {
        if (!candidate) continue;
        const normalized = candidate.trim().toLowerCase();
        if (isValidEmail(normalized)) {
            return normalized;
        }
    }
    return null;
}

export async function POST(
    req: NextRequest,
    { params }: { params: Promise<{ id: string }> }
) {
    try {
        const user = await getRequestUser(req);
        if (!user?.id) {
            return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
        }

        const { id } = await params;
        const ip = getRequestIp(req.headers);
        const rateLimit = await consumeRateLimit({
            key: `escrow:fund:${user.id}:${id}:${ip}`,
            limit: 15,
            windowMs: 10 * 60 * 1000,
        });
        if (!rateLimit.allowed) {
            return NextResponse.json(
                { error: "Too many payment initialization attempts. Please try again later." },
                {
                    status: 429,
                    headers: {
                        "retry-after": Math.ceil(rateLimit.retryAfterMs / 1000).toString(),
                    },
                }
            );
        }

        return await runIdempotentJson<Record<string, unknown>>({
            key: req.headers.get("idempotency-key"),
            actorId: user.id,
            scope: `escrow:fund:${id}`,
            fingerprint: { escrowId: id },
            execute: async () => {
                const escrow = await db.escrow.findUnique({
                    where: { id },
                    include: {
                        buyer: { select: { email: true } },
                    },
                });

                if (!escrow) {
                    return { status: 404, body: { error: "Escrow not found" } };
                }

                if (escrow.buyerId !== user.id) {
                    return {
                        status: 403,
                        body: { error: "Only the buyer can fund this escrow" },
                    };
                }

                if (escrow.status !== "AWAITING_PAYMENT") {
                    return {
                        status: 400,
                        body: { error: "Escrow is not awaiting payment" },
                    };
                }

                const buyerEmail = resolveFundingEmail([
                    escrow.buyer.email,
                    user.email,
                ]);
                if (!buyerEmail) {
                    return {
                        status: 400,
                        body: {
                            error:
                                "Buyer email is missing or invalid. Update account email before funding escrow.",
                        },
                    };
                }

                const fundingAmountKobo = computeEscrowFundingAmountKobo({
                    amountKobo: escrow.amount,
                    feeKobo: escrow.fee,
                    feePayer: escrow.feePayer,
                });

                const riskDecision = await runRiskAssessment({
                    event: "FUNDING_INIT",
                    actorId: user.id,
                    amountKobo: fundingAmountKobo,
                    ipAddress: ip,
                    userAgent: req.headers.get("user-agent") || undefined,
                    source: "api.escrow.fund",
                    resourceId: escrow.id,
                });

                if (riskDecision.action !== "ALLOW") {
                    return {
                        status: getRiskDecisionHttpStatus(riskDecision.action),
                        body: buildRiskBlockedResponse(
                            riskDecision,
                            "Funding initialization blocked by risk controls."
                        ),
                    };
                }

                let payment;
                try {
                    payment = await initializePayment({
                        email: buyerEmail,
                        amount: Number(fundingAmountKobo),
                        reference: escrow.paymentReference!,
                        callbackUrl: `${process.env.NEXT_PUBLIC_APP_URL}/escrow/payment/verify?escrowId=${encodeURIComponent(
                            escrow.id
                        )}`,
                        metadata: {
                            escrow_id: escrow.id,
                            type: "escrow_funding",
                            fee_payer: escrow.feePayer,
                            escrow_amount_kobo: escrow.amount.toString(),
                            escrow_fee_kobo: escrow.fee.toString(),
                            total_funding_kobo: fundingAmountKobo.toString(),
                        },
                    });
                } catch (error) {
                    const message = error instanceof Error ? error.message : "";
                    if (
                        message.includes("invalid_email_address") ||
                        message.includes("Invalid Email Address")
                    ) {
                        return {
                            status: 400,
                            body: {
                                error:
                                    "Funding failed because the buyer email on record is invalid for payment processing.",
                            },
                        };
                    }
                    throw error;
                }

                await db.escrow.update({
                    where: { id },
                    data: { paymentUrl: payment.authorizationUrl },
                });

                return {
                    status: 200,
                    body: {
                        message: "Payment initialized",
                        paymentUrl: payment.authorizationUrl,
                        reference: payment.reference,
                        amountKobo: fundingAmountKobo.toString(),
                    },
                };
            },
        });
    } catch (error) {
        console.error("Fund escrow error:", error);
        return NextResponse.json(
            { error: "Failed to initialize payment" },
            { status: 500 }
        );
    }
}

