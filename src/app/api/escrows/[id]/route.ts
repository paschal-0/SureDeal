/**
 * GET   /api/escrows/[id] — Get escrow details
 * PATCH /api/escrows/[id] — Update escrow (confirm delivery, mark delivered)
 */

import { NextRequest, NextResponse } from "next/server";
import { jsonSafe } from "@/lib/api-response";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { decryptNullable } from "@/lib/encryption";
import {
    transitionEscrow,
    markDelivered,
    confirmDelivery,
    initiateEscrowPayout,
} from "@/lib/escrow-engine";
import { runIdempotentJson } from "@/lib/idempotency";
import { consumeRateLimit, getRequestIp } from "@/lib/rate-limit";
import { hasAdminPermission } from "@/lib/rbac";
import { isRiskBlockedError } from "@/lib/risk-engine";
import { EscrowStatus } from "@prisma/client";

function maskBankAccount(accountNo?: string | null) {
    if (!accountNo) return null;
    const normalized = accountNo.trim();
    if (normalized.length <= 4) return normalized;
    return `${"*".repeat(Math.max(normalized.length - 4, 0))}${normalized.slice(-4)}`;
}

export async function GET(
    req: NextRequest,
    { params }: { params: Promise<{ id: string }> }
) {
    try {
        const session = await auth();
        if (!session?.user?.id) {
            return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
        }

        const { id } = await params;

        const escrow = await db.escrow.findUnique({
            where: { id },
            include: {
                buyer: {
                    select: { id: true, name: true, email: true, image: true },
                },
                seller: {
                    select: { id: true, name: true, email: true, image: true, bankName: true, bankAccountNo: true },
                },
                statusHistory: {
                    orderBy: { createdAt: "desc" },
                    include: {
                        changedBy: { select: { id: true, name: true } },
                    },
                },
                transactions: {
                    orderBy: { createdAt: "desc" },
                },
                disputes: {
                    include: {
                        evidence: true,
                        openedBy: { select: { id: true, name: true } },
                    },
                },
            },
        });

        if (!escrow) {
            return NextResponse.json({ error: "Escrow not found" }, { status: 404 });
        }

        // Only buyer, seller, or admin can view
        const isParty =
            escrow.buyerId === session.user.id ||
            escrow.sellerId === session.user.id;
        const isAdmin = hasAdminPermission(
            (session.user as { role?: string }).role,
            "ESCROW_GLOBAL_READ"
        );

        if (!isParty && !isAdmin) {
            return NextResponse.json({ error: "Forbidden" }, { status: 403 });
        }

        const canViewSellerBankContext = isAdmin || escrow.sellerId === session.user.id;
        const sellerBankAccountNo = decryptNullable(escrow.seller.bankAccountNo);
        const escrowResponse = {
            ...escrow,
            seller: {
                ...escrow.seller,
                bankAccountNo: undefined,
                bankAccountNoMasked: canViewSellerBankContext
                    ? maskBankAccount(sellerBankAccountNo)
                    : null,
            },
        };

        return jsonSafe({ escrow: escrowResponse });
    } catch (error) {
        console.error("Get escrow error:", error);
        return NextResponse.json(
            { error: "Internal server error" },
            { status: 500 }
        );
    }
}

export async function PATCH(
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
            key: `escrow:update:${session.user.id}:${id}:${ip}`,
            limit: 30,
            windowMs: 10 * 60 * 1000,
        });
        if (!rateLimit.allowed) {
            return NextResponse.json(
                { error: "Too many escrow action attempts. Please try again later." },
                {
                    status: 429,
                    headers: {
                        "retry-after": Math.ceil(rateLimit.retryAfterMs / 1000).toString(),
                    },
                }
            );
        }

        const body = await req.json();
        const action = typeof body?.action === "string" ? body.action : "";
        const reason =
            typeof body?.reason === "string" ? body.reason.trim() : undefined;

        if (!["mark_delivered", "confirm_delivery", "cancel"].includes(action)) {
            return NextResponse.json(
                { error: "Invalid action" },
                { status: 400 }
            );
        }

        return await runIdempotentJson<Record<string, unknown>>({
            key: req.headers.get("idempotency-key"),
            actorId: session.user.id,
            scope: `escrow:update:${id}`,
            fingerprint: { escrowId: id, action, reason: reason || null },
            execute: async () => {
                let escrow;
                let payoutInitiated = false;
                let payoutRisk: Record<string, unknown> | null = null;

                switch (action) {
                    case "mark_delivered":
                        escrow = await markDelivered(id, session.user.id);
                        break;
                    case "confirm_delivery":
                        escrow = await confirmDelivery(id, session.user.id);
                        try {
                            const payoutResult = await initiateEscrowPayout(id, {
                                initiatedById: session.user.id,
                                ipAddress: ip,
                                userAgent: req.headers.get("user-agent") || undefined,
                                source: "api.escrow.confirm_delivery",
                            });
                            payoutInitiated = payoutResult.initiated;
                        } catch (payoutError) {
                            if (isRiskBlockedError(payoutError)) {
                                payoutRisk = payoutError.payload;
                            } else {
                                // Don't fail delivery confirmation if payout starts later.
                                console.error("Payout initiation warning:", payoutError);
                            }
                        }
                        break;
                    case "cancel":
                        escrow = await transitionEscrow(
                            id,
                            EscrowStatus.CANCELLED,
                            session.user.id,
                            reason || "Cancelled by user"
                        );
                        break;
                    default:
                        return { status: 400, body: { error: "Invalid action" } };
                }

                return {
                    status: 200,
                    body: {
                        message: "Escrow updated",
                        escrow,
                        payoutInitiated,
                        payoutRisk,
                    },
                };
            },
        });
    } catch (error) {
        if (error instanceof Error) {
            return NextResponse.json({ error: error.message }, { status: 400 });
        }
        console.error("Update escrow error:", error);
        return NextResponse.json(
            { error: "Internal server error" },
            { status: 500 }
        );
    }
}

