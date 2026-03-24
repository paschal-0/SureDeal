/**
 * POST /api/escrows/[id]/dispute — Open a dispute on an escrow
 */

import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { transitionEscrow } from "@/lib/escrow-engine";
import { runIdempotentJson } from "@/lib/idempotency";
import { consumeRateLimit, getRequestIp } from "@/lib/rate-limit";
import { createDisputeSchema } from "@/lib/validations";
import { EscrowStatus } from "@prisma/client";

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
        const rateLimit = consumeRateLimit({
            key: `escrow:dispute:${session.user.id}:${id}:${ip}`,
            limit: 8,
            windowMs: 60 * 60 * 1000,
        });
        if (!rateLimit.allowed) {
            return NextResponse.json(
                { error: "Too many dispute attempts. Please try again later." },
                {
                    status: 429,
                    headers: {
                        "retry-after": Math.ceil(rateLimit.retryAfterMs / 1000).toString(),
                    },
                }
            );
        }

        const body = await req.json();
        const validated = createDisputeSchema.parse({ ...body, escrowId: id });

        return runIdempotentJson<Record<string, unknown>>({
            key: req.headers.get("idempotency-key"),
            actorId: session.user.id,
            scope: `escrow:dispute:${id}`,
            fingerprint: {
                ...validated,
                openedById: session.user.id,
            },
            execute: async () => {
                const escrow = await db.escrow.findUnique({
                    where: { id },
                });

                if (!escrow) {
                    return { status: 404, body: { error: "Escrow not found" } };
                }

                if (
                    escrow.buyerId !== session.user.id &&
                    escrow.sellerId !== session.user.id
                ) {
                    return { status: 403, body: { error: "Forbidden" } };
                }

                if (
                    escrow.status !== EscrowStatus.FUNDED &&
                    escrow.status !== EscrowStatus.DELIVERED
                ) {
                    return {
                        status: 400,
                        body: {
                            error: "Cannot open a dispute on this escrow in its current state",
                        },
                    };
                }

                const existingDispute = await db.dispute.findFirst({
                    where: {
                        escrowId: id,
                        status: { in: ["OPEN", "UNDER_REVIEW", "EVIDENCE_REQUESTED"] },
                    },
                });

                if (existingDispute) {
                    return {
                        status: 409,
                        body: { error: "There is already an open dispute on this escrow" },
                    };
                }

                const dispute = await db.$transaction(async (tx) => {
                    return tx.dispute.create({
                        data: {
                            escrowId: id,
                            openedById: session.user!.id,
                            reason: validated.reason,
                            description: validated.description,
                        },
                    });
                });

                await transitionEscrow(
                    id,
                    EscrowStatus.DISPUTED,
                    session.user.id,
                    `Dispute opened: ${validated.reason}`
                );

                return {
                    status: 201,
                    body: { message: "Dispute opened", dispute },
                };
            },
        });
    } catch (error) {
        if (error instanceof Error) {
            if (error.name === "ZodError") {
                return NextResponse.json(
                    { error: "Validation failed", details: error },
                    { status: 400 }
                );
            }
            return NextResponse.json({ error: error.message }, { status: 400 });
        }
        console.error("Create dispute error:", error);
        return NextResponse.json(
            { error: "Internal server error" },
            { status: 500 }
        );
    }
}
