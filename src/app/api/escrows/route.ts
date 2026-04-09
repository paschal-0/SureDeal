/**
 * POST /api/escrows — Create a new escrow
 * GET  /api/escrows — List escrows for the authenticated user
 */

import { NextRequest, NextResponse } from "next/server";
import { jsonSafe, toJsonSafe } from "@/lib/api-response";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { createEscrowOrInvite, getUserEscrows } from "@/lib/escrow-engine";
import { runIdempotentJson } from "@/lib/idempotency";
import { isKycVerified, requiresKycForEscrowAmount } from "@/lib/kyc";
import { sendEmail } from "@/lib/mailer";
import { consumeRateLimit, getRequestIp } from "@/lib/rate-limit";
import { hasAdminPermission } from "@/lib/rbac";
import { createEscrowSchema } from "@/lib/validations";
import { EscrowStatus } from "@prisma/client";
import { formatCurrency } from "@/lib/utils";

function getAppBaseUrl(req: NextRequest) {
    const envBase =
        process.env.APP_BASE_URL?.trim() || process.env.NEXTAUTH_URL?.trim() || "";
    const base = envBase || req.nextUrl.origin;
    return base.endsWith("/") ? base.slice(0, -1) : base;
}

export async function POST(req: NextRequest) {
    try {
        const session = await auth();
        if (!session?.user?.id) {
            return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
        }

        const ip = getRequestIp(req.headers);
        const rateLimit = await consumeRateLimit({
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
        const initiatorRole = validated.initiatorRole || "BUYER";
        const counterpartyEmailRaw =
            initiatorRole === "BUYER"
                ? validated.counterpartyEmail || validated.sellerEmail
                : validated.counterpartyEmail || validated.buyerEmail;
        const counterpartyEmail = counterpartyEmailRaw?.trim().toLowerCase();

        if (!counterpartyEmail) {
            return NextResponse.json(
                {
                    error:
                        initiatorRole === "BUYER"
                            ? "Seller email is required."
                            : "Buyer email is required.",
                },
                { status: 400 }
            );
        }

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

        return await runIdempotentJson<Record<string, unknown>>({
            key: req.headers.get("idempotency-key"),
            actorId: session.user.id,
            scope: "escrow:create",
            fingerprint: {
                ...validated,
                buyerId: session.user.id,
            },
            execute: async () => {
                const result = await createEscrowOrInvite({
                    title: validated.title,
                    description: validated.description,
                    amount: validated.amount,
                    currency: validated.currency,
                    category: validated.category,
                    initiatorId: session.user.id,
                    initiatorRole,
                    counterpartyEmail,
                    inspectionPeriod: validated.inspectionPeriod,
                    deliveryDeadline: validated.deliveryDeadline
                        ? new Date(validated.deliveryDeadline)
                        : undefined,
                });

                if (result.kind === "escrow_created") {
                    return {
                        status: 201,
                        body: { message: "Escrow created", escrow: toJsonSafe(result.escrow) },
                    };
                }

                const appBaseUrl = getAppBaseUrl(req);
                const registerUrl = `${appBaseUrl}/auth/register?email=${encodeURIComponent(
                    result.invite.counterpartyEmail
                )}&escrowInvite=true`;
                const initiatorRoleLabel =
                    result.invite.initiatorRole === "BUYER" ? "buyer" : "seller";
                const counterpartyRoleLabel =
                    result.invite.initiatorRole === "BUYER" ? "seller" : "buyer";
                const amountLabel = formatCurrency(
                    result.invite.amountInKobo,
                    result.invite.currency
                );

                let invitationEmailDispatched = false;
                let inviteEmailError: string | undefined;

                try {
                    invitationEmailDispatched = await sendEmail({
                        to: result.invite.counterpartyEmail,
                        subject: "You were invited to join a SureDeal escrow",
                        text: `You have been invited by ${result.invite.initiatorName} to join an escrow as the ${counterpartyRoleLabel}.\n\nDeal: ${result.invite.title}\nAmount: ${amountLabel}\n\nComplete signup to continue: ${registerUrl}\n\nThis invite expires on ${result.invite.expiresAt?.toISOString() || "N/A"}.`,
                        html: `<p>You have been invited by <strong>${result.invite.initiatorName}</strong> to join an escrow as the <strong>${counterpartyRoleLabel}</strong>.</p>
<p><strong>Deal:</strong> ${result.invite.title}<br/><strong>Amount:</strong> ${amountLabel}</p>
<p><a href="${registerUrl}">Create your SureDeal account to continue</a></p>
<p>This invite expires on ${result.invite.expiresAt?.toISOString() || "N/A"}.</p>`,
                    });
                    if (!invitationEmailDispatched) {
                        inviteEmailError = "Email dispatch skipped (mailer not configured).";
                    }
                } catch (mailError) {
                    console.warn("Escrow invite email dispatch failed:", mailError);
                    inviteEmailError =
                        mailError instanceof Error
                            ? mailError.message
                            : "Email dispatch failed";
                }

                const invitationMessage = invitationEmailDispatched
                    ? `No account found for ${counterpartyEmail}. Invitation email sent to continue escrow onboarding.`
                    : `No account found for ${counterpartyEmail}. Invitation was created, but email delivery failed. Verify your mail provider/domain configuration and resend from Invitation Queue.`;

                return {
                    status: 202,
                    body: {
                        message: invitationMessage,
                        invitationSent: true,
                        invitationEmailDispatched,
                        invitationEmailError: inviteEmailError,
                        invite: {
                            id: result.invite.id,
                            counterpartyEmail: result.invite.counterpartyEmail,
                            initiatorRole: initiatorRoleLabel,
                            expectedCounterpartyRole: counterpartyRoleLabel,
                            title: result.invite.title,
                            amount: amountLabel,
                            expiresAt: result.invite.expiresAt?.toISOString() || null,
                            registerUrl,
                        },
                    },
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
        const rawStatus = searchParams.get("status");
        const rawRole = searchParams.get("role");
        const rawPage = Number.parseInt(searchParams.get("page") || "1", 10);
        const rawLimit = Number.parseInt(searchParams.get("limit") || "10", 10);
        const rawQuery = searchParams.get("q")?.trim();
        const rawScope = searchParams.get("scope");
        const rawUserId = searchParams.get("userId")?.trim();

        const status =
            rawStatus && Object.values(EscrowStatus).includes(rawStatus as EscrowStatus)
                ? (rawStatus as EscrowStatus)
                : undefined;
        const role =
            rawRole === "buyer" || rawRole === "seller" || rawRole === "both"
                ? rawRole
                : "both";
        const page = Number.isFinite(rawPage) && rawPage > 0 ? rawPage : 1;
        const limit =
            Number.isFinite(rawLimit) && rawLimit > 0
                ? Math.min(rawLimit, 50)
                : 10;
        const q = rawQuery ? rawQuery.slice(0, 80) : undefined;
        const isAdmin = hasAdminPermission(session.user.role, "ESCROW_GLOBAL_READ");
        const includeAll = isAdmin && rawScope === "all";
        const userIdFilter = includeAll && rawUserId ? rawUserId : undefined;

        const result = await getUserEscrows(session.user.id, {
            status,
            role,
            page,
            limit,
            q,
            includeAll,
            userIdFilter,
        });

        return jsonSafe(result);
    } catch (error) {
        console.error("List escrows error:", error);
        return NextResponse.json(
            { error: "Internal server error" },
            { status: 500 }
        );
    }
}

