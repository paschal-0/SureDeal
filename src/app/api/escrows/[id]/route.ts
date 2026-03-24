/**
 * GET   /api/escrows/[id] — Get escrow details
 * PATCH /api/escrows/[id] — Update escrow (confirm delivery, mark delivered)
 */

import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import {
    transitionEscrow,
    markDelivered,
    confirmDelivery,
    initiateEscrowPayout,
} from "@/lib/escrow-engine";
import { EscrowStatus } from "@prisma/client";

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
        const isAdmin = (session.user as { role: string }).role === "ADMIN";

        if (!isParty && !isAdmin) {
            return NextResponse.json({ error: "Forbidden" }, { status: 403 });
        }

        return NextResponse.json({ escrow });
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
        const body = await req.json();
        const { action, reason } = body;

        let escrow;
        let payoutInitiated = false;

        switch (action) {
            case "mark_delivered":
                escrow = await markDelivered(id, session.user.id);
                break;
            case "confirm_delivery":
                escrow = await confirmDelivery(id, session.user.id);
                try {
                    const payoutResult = await initiateEscrowPayout(id);
                    payoutInitiated = payoutResult.initiated;
                } catch (payoutError) {
                    // Don't fail delivery confirmation if payout starts later.
                    console.error("Payout initiation warning:", payoutError);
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
                return NextResponse.json(
                    { error: "Invalid action" },
                    { status: 400 }
                );
        }

        return NextResponse.json({
            message: "Escrow updated",
            escrow,
            payoutInitiated,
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
