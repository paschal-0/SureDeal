/**
 * POST /api/escrows/[id]/fund — Initialize payment for an escrow
 */

import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { runIdempotentJson } from "@/lib/idempotency";
import { initializePayment } from "@/lib/payments";
import { consumeRateLimit, getRequestIp } from "@/lib/rate-limit";
import {
    buildRiskBlockedResponse,
    getRiskDecisionHttpStatus,
    runRiskAssessment,
} from "@/lib/risk-engine";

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
        const ip = getRequestIp(req.headers);
        const rateLimit = await consumeRateLimit({
            key: `escrow:fund:${session.user.id}:${id}:${ip}`,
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
            actorId: session.user.id,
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

                if (escrow.buyerId !== session.user.id) {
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

                const riskDecision = await runRiskAssessment({
                    event: "FUNDING_INIT",
                    actorId: session.user.id,
                    amountKobo: escrow.amount,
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

                const payment = await initializePayment({
                    email: escrow.buyer.email,
                    amount: Number(escrow.amount),
                    reference: escrow.paymentReference!,
                    callbackUrl: `${process.env.NEXT_PUBLIC_APP_URL}/escrow/payment/verify?escrowId=${encodeURIComponent(
                        escrow.id
                    )}`,
                    metadata: {
                        escrow_id: escrow.id,
                        type: "escrow_funding",
                    },
                });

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

