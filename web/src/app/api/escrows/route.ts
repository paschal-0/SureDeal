/**
 * POST /api/escrows — Create a new escrow
 * GET  /api/escrows — List escrows for the authenticated user
 */

import { NextRequest, NextResponse } from "next/server";
import { jsonSafe, toJsonSafe } from "@/lib/api-response";
import {
    evaluateEscrowAmountByTier,
    isIdentityBlockedBySanctions,
} from "@/lib/compliance";
import { db } from "@/lib/db";
import { createEscrowOrInvite, getUserEscrows } from "@/lib/escrow-engine";
import { runIdempotentJson } from "@/lib/idempotency";
import { isKycVerified } from "@/lib/kyc";
import { sendEmail } from "@/lib/mailer";
import { consumeRateLimit, getRequestIp } from "@/lib/rate-limit";
import { hasAdminPermission, hasAdminRole } from "@/lib/rbac";
import {
    buildRiskBlockedResponse,
    getRiskDecisionHttpStatus,
    runRiskAssessment,
} from "@/lib/risk-engine";
import { getRequestUser } from "@/lib/request-user";
import { createEscrowSchema } from "@/lib/validations";
import { EscrowStatus } from "@prisma/client";
import { formatCurrency } from "@/lib/utils";

const HIGH_VALUE_ESCROW_KYC_THRESHOLD_NGN = 100_000;

function getAppBaseUrl(req: NextRequest) {
    const envBase =
        process.env.APP_BASE_URL?.trim() || process.env.NEXTAUTH_URL?.trim() || "";
    const requestOrigin =
        req.nextUrl?.origin ||
        (() => {
            try {
                return new URL(req.url).origin;
            } catch {
                return "http://localhost:3000";
            }
        })();
    const base = envBase || requestOrigin;
    return base.endsWith("/") ? base.slice(0, -1) : base;
}

export async function POST(req: NextRequest) {
    try {
        const user = await getRequestUser(req);
        if (!user?.id) {
            return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
        }
        if (hasAdminRole(user.role)) {
            return NextResponse.json(
                {
                    error:
                        "Admin accounts are restricted to oversight workflows and cannot create escrows.",
                },
                { status: 403 }
            );
        }

        const ip = getRequestIp(req.headers);
        const rateLimit = await consumeRateLimit({
            key: `escrow:create:${user.id}:${ip}`,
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

        const [initiator, counterpartyUser] = await Promise.all([
            db.user.findUnique({
                where: { id: user.id },
                select: { id: true, email: true, kycStatus: true },
            }),
            db.user.findUnique({
                where: { email: counterpartyEmail },
                select: {
                    email: true,
                    kycStatus: true,
                    accountState: true,
                    emailVerified: true,
                },
            }),
        ]);

        if (!initiator) {
            return NextResponse.json({ error: "User not found" }, { status: 404 });
        }

        const initiatorEmail =
            initiator.email?.trim().toLowerCase() ||
            user.email?.trim().toLowerCase() ||
            null;

        if (initiatorEmail && isIdentityBlockedBySanctions(initiatorEmail)) {
            return NextResponse.json(
                { error: "Your account is restricted for compliance review." },
                { status: 403 }
            );
        }

        const counterpartyAddress = counterpartyUser?.email || counterpartyEmail;
        if (isIdentityBlockedBySanctions(counterpartyAddress)) {
            return NextResponse.json(
                {
                    error:
                        "Counterparty is restricted by compliance controls. Contact support for review.",
                },
                { status: 403 }
            );
        }

        if (!isKycVerified(initiator.kycStatus)) {
            return NextResponse.json(
                {
                    error:
                        "KYC verification is required before creating any escrow.",
                    kycStatus: initiator.kycStatus,
                    action: {
                        type: "COMPLETE_KYC",
                        href: "/dashboard/kyc",
                    },
                },
                { status: 403 }
            );
        }

        const tierCheck = evaluateEscrowAmountByTier({
            amountNgn: validated.amount,
            kycStatus: initiator.kycStatus,
        });
        if (!tierCheck.allowed) {
            return NextResponse.json(
                {
                    error:
                        "Escrow amount exceeds your current KYC tier limit. Complete additional verification.",
                    kycStatus: initiator.kycStatus,
                    tierLimitNgn: tierCheck.limitNgn,
                },
                { status: 403 }
            );
        }

        if (validated.amount > HIGH_VALUE_ESCROW_KYC_THRESHOLD_NGN) {
            if (!counterpartyUser) {
                return NextResponse.json(
                    {
                        error:
                            "High-value escrows require a registered counterparty with Tier 2 KYC completed.",
                    },
                    { status: 403 }
                );
            }

            if (!counterpartyUser.emailVerified) {
                return NextResponse.json(
                    {
                        error:
                            "Counterparty must verify their email before high-value escrow creation.",
                    },
                    { status: 403 }
                );
            }

            if (!isKycVerified(counterpartyUser.kycStatus)) {
                return NextResponse.json(
                    {
                        error:
                            "Counterparty must complete Tier 2 KYC before high-value escrow creation.",
                    },
                    { status: 403 }
                );
            }
        }

        return await runIdempotentJson<Record<string, unknown>>({
            key: req.headers.get("idempotency-key"),
            actorId: user.id,
            scope: "escrow:create",
            fingerprint: {
                ...validated,
                buyerId: user.id,
            },
            execute: async () => {
                const riskDecision = await runRiskAssessment({
                    event: "ESCROW_CREATE",
                    actorId: user.id,
                    amountKobo: BigInt(Math.round(validated.amount * 100)),
                    ipAddress: ip,
                    userAgent: req.headers.get("user-agent") || undefined,
                    source: "api.escrow.create",
                    resourceId: counterpartyEmail,
                });

                if (riskDecision.action !== "ALLOW") {
                    return {
                        status: getRiskDecisionHttpStatus(riskDecision.action),
                        body: buildRiskBlockedResponse(
                            riskDecision,
                            "Escrow creation blocked by risk controls."
                        ),
                    };
                }

                const result = await createEscrowOrInvite({
                    title: validated.title,
                    description: validated.description,
                    amount: validated.amount,
                    currency: validated.currency,
                    category: validated.category,
                    initiatorId: user.id,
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
        const user = await getRequestUser(req);
        if (!user?.id) {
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
        const isAdmin = hasAdminPermission(user.role, "ESCROW_GLOBAL_READ");
        const includeAll = isAdmin && rawScope === "all";
        const userIdFilter = includeAll && rawUserId ? rawUserId : undefined;

        const result = await getUserEscrows(user.id, {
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

