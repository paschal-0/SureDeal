/**
 * POST /api/escrows/[id]/dispute — Open a dispute on an escrow
 */

import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { openDisputeAtomically } from "@/lib/escrow-engine";
import { runIdempotentJson } from "@/lib/idempotency";
import { consumeRateLimit, getRequestIp } from "@/lib/rate-limit";
import { createDisputeSchema } from "@/lib/validations";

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

        return await runIdempotentJson<Record<string, unknown>>({
            key: req.headers.get("idempotency-key"),
            actorId: session.user.id,
            scope: `escrow:dispute:${id}`,
            fingerprint: {
                ...validated,
                openedById: session.user.id,
            },
            execute: async () => {
                try {
                    const dispute = await openDisputeAtomically({
                        escrowId: id,
                        openedById: session.user.id,
                        reason: validated.reason,
                        description: validated.description,
                    });

                    return {
                        status: 201,
                        body: { message: "Dispute opened", dispute },
                    };
                } catch (error) {
                    const message =
                        error instanceof Error ? error.message : "Failed to open dispute";

                    if (message === "Escrow not found") {
                        return { status: 404, body: { error: message } };
                    }

                    if (message === "Forbidden") {
                        return { status: 403, body: { error: message } };
                    }

                    if (message === "There is already an open dispute on this escrow") {
                        return { status: 409, body: { error: message } };
                    }

                    if (
                        message === "Cannot open a dispute on this escrow in its current state"
                    ) {
                        return { status: 400, body: { error: message } };
                    }

                    if (message === "Escrow state changed during dispute creation. Retry.") {
                        return { status: 409, body: { error: message } };
                    }

                    throw error;
                }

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

