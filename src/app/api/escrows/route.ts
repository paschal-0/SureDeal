/**
 * POST /api/escrows — Create a new escrow
 * GET  /api/escrows — List escrows for the authenticated user
 */

import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { createEscrow, getUserEscrows } from "@/lib/escrow-engine";
import { runIdempotentJson } from "@/lib/idempotency";
import { isKycVerified, requiresKycForEscrowAmount } from "@/lib/kyc";
import { consumeRateLimit, getRequestIp } from "@/lib/rate-limit";
import { createEscrowSchema } from "@/lib/validations";
import { EscrowStatus } from "@prisma/client";

export async function POST(req: NextRequest) {
    try {
        const session = await auth();
        if (!session?.user?.id) {
            return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
        }

        const ip = getRequestIp(req.headers);
        const rateLimit = consumeRateLimit({
            key: `escrow:create:${session.user.id}:${ip}`,
            limit: 12,
            windowMs: 15 * 60 * 1000,
        });
        if (!rateLimit.allowed) {
            return NextResponse.json(
                { error: "Too many escrow creation attempts. Please try again later." },
                {
                    status: 429,
                    headers: {
                        "retry-after": Math.ceil(rateLimit.retryAfterMs / 1000).toString(),
                    },
                }
            );
        }

        const body = await req.json();
        const validated = createEscrowSchema.parse(body);

        if (requiresKycForEscrowAmount(validated.amount)) {
            const user = await db.user.findUnique({
                where: { id: session.user.id },
                select: { kycStatus: true },
            });

            if (!user) {
                return NextResponse.json({ error: "User not found" }, { status: 404 });
            }

            if (!isKycVerified(user.kycStatus)) {
                return NextResponse.json(
                    {
                        error:
                            "KYC verification is required before creating high-value escrows.",
                        kycStatus: user.kycStatus,
                        requiredMinAmountNgn: process.env.KYC_REQUIRED_MIN_AMOUNT_NGN || "100000",
                    },
                    { status: 403 }
                );
            }
        }

        return runIdempotentJson<Record<string, unknown>>({
            key: req.headers.get("idempotency-key"),
            actorId: session.user.id,
            scope: "escrow:create",
            fingerprint: {
                ...validated,
                buyerId: session.user.id,
            },
            execute: async () => {
                const escrow = await createEscrow({
                    ...validated,
                    buyerId: session.user.id,
                    deliveryDeadline: validated.deliveryDeadline
                        ? new Date(validated.deliveryDeadline)
                        : undefined,
                });

                return {
                    status: 201,
                    body: { message: "Escrow created", escrow },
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
        console.error("Create escrow error:", error);
        return NextResponse.json(
            { error: "Internal server error" },
            { status: 500 }
        );
    }
}

export async function GET(req: NextRequest) {
    try {
        const session = await auth();
        if (!session?.user?.id) {
            return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
        }

        const { searchParams } = new URL(req.url);
        const status = searchParams.get("status") as EscrowStatus | null;
        const role = searchParams.get("role") as "buyer" | "seller" | "both" | null;
        const page = parseInt(searchParams.get("page") || "1");
        const limit = parseInt(searchParams.get("limit") || "10");

        const result = await getUserEscrows(session.user.id, {
            status: status || undefined,
            role: role || "both",
            page,
            limit,
        });

        return NextResponse.json(result);
    } catch (error) {
        console.error("List escrows error:", error);
        return NextResponse.json(
            { error: "Internal server error" },
            { status: 500 }
        );
    }
}
