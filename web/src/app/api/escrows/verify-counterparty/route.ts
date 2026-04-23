import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { consumeRateLimit, getRequestIp } from "@/lib/rate-limit";
import { getRequestUser } from "@/lib/request-user";

const verifyCounterpartySchema = z.object({
  email: z.string().email("Invalid counterparty email address"),
  initiatorRole: z.enum(["BUYER", "SELLER"]).default("BUYER"),
  amountNgn: z.number().positive().optional(),
});

const HIGH_VALUE_ESCROW_KYC_THRESHOLD_NGN = 100_000;
const VERIFY_COUNTERPARTY_RATE_LIMIT = 30;
const VERIFY_COUNTERPARTY_WINDOW_MS = 15 * 60 * 1000;

export async function POST(req: NextRequest) {
  try {
    const user = await getRequestUser(req);
    if (!user?.id) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const ip = getRequestIp(req.headers);
    const rateLimit = await consumeRateLimit({
      key: `escrow:verify-counterparty:${user.id}:${ip}`,
      limit: VERIFY_COUNTERPARTY_RATE_LIMIT,
      windowMs: VERIFY_COUNTERPARTY_WINDOW_MS,
    });
    if (!rateLimit.allowed) {
      return NextResponse.json(
        { error: "Too many verification attempts. Please try again later." },
        {
          status: 429,
          headers: {
            "retry-after": Math.ceil(rateLimit.retryAfterMs / 1000).toString(),
          },
        }
      );
    }

    const body = await req.json();
    const validated = verifyCounterpartySchema.parse(body);
    const email = validated.email.trim().toLowerCase();

    const initiator = await db.user.findUnique({
      where: { id: user.id },
      select: { email: true },
    });

    if (initiator?.email && initiator.email.toLowerCase() === email) {
      return NextResponse.json(
        { error: "Counterparty email cannot match your account email." },
        { status: 400 }
      );
    }

    const [counterpartyUser, pendingInvite] = await Promise.all([
      db.user.findUnique({
        where: { email },
        select: {
          accountState: true,
          emailVerified: true,
          kycStatus: true,
        },
      }),
      db.escrowInvite.findFirst({
        where: {
          initiatorId: user.id,
          counterpartyEmail: email,
          status: "PENDING",
          OR: [{ expiresAt: null }, { expiresAt: { gt: new Date() } }],
        },
        orderBy: { createdAt: "desc" },
        select: {
          id: true,
          createdAt: true,
          expiresAt: true,
        },
      }),
    ]);

    const isHighValueEscrow =
      typeof validated.amountNgn === "number" &&
      validated.amountNgn > HIGH_VALUE_ESCROW_KYC_THRESHOLD_NGN;
    const hasEligibleRegisteredCounterparty =
      counterpartyUser?.accountState === "ACTIVE" &&
      (!isHighValueEscrow ||
        (Boolean(counterpartyUser.emailVerified) &&
          counterpartyUser.kycStatus === "VERIFIED"));
    const canProceed =
      hasEligibleRegisteredCounterparty || (!counterpartyUser && !isHighValueEscrow);

    return NextResponse.json({
      canProceed,
      message: canProceed
        ? "Counterparty check completed. You can proceed to submit escrow."
        : isHighValueEscrow
          ? "Counterparty is not currently eligible for high-value escrow. Ask them to complete account verification."
          : "Counterparty is not currently eligible for escrow. Ask them to verify their account status.",
      pendingInvite: pendingInvite
        ? {
            id: pendingInvite.id,
            createdAt: pendingInvite.createdAt.toISOString(),
            expiresAt: pendingInvite.expiresAt?.toISOString() ?? null,
          }
        : null,
    });
  } catch (error) {
    if (error instanceof Error && error.name === "ZodError") {
      return NextResponse.json(
        { error: "Validation failed", details: error },
        { status: 400 }
      );
    }
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
