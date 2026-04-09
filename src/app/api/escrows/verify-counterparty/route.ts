import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";

const verifyCounterpartySchema = z.object({
  email: z.string().email("Invalid counterparty email address"),
  initiatorRole: z.enum(["BUYER", "SELLER"]).default("BUYER"),
});

export async function POST(req: NextRequest) {
  try {
    const session = await auth();
    if (!session?.user?.id) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const body = await req.json();
    const validated = verifyCounterpartySchema.parse(body);
    const email = validated.email.trim().toLowerCase();

    const initiator = await db.user.findUnique({
      where: { id: session.user.id },
      select: { email: true },
    });

    if (initiator?.email && initiator.email.toLowerCase() === email) {
      return NextResponse.json(
        { error: "Counterparty email cannot match your account email." },
        { status: 400 }
      );
    }

    const [user, pendingInvite] = await Promise.all([
      db.user.findUnique({
        where: { email },
        select: {
          id: true,
          email: true,
          role: true,
          accountState: true,
          emailVerified: true,
          kycStatus: true,
        },
      }),
      db.escrowInvite.findFirst({
        where: {
          initiatorId: session.user.id,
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

    if (!user) {
      return NextResponse.json({
        exists: false,
        canProceed: true,
        message:
          "No existing account found. The counterparty will receive an escrow invite email when you submit.",
        pendingInvite: pendingInvite
          ? {
              id: pendingInvite.id,
              createdAt: pendingInvite.createdAt.toISOString(),
              expiresAt: pendingInvite.expiresAt?.toISOString() ?? null,
            }
          : null,
      });
    }

    const canProceed = user.accountState === "ACTIVE";
    return NextResponse.json({
      exists: true,
      canProceed,
      message: canProceed
        ? "Counterparty account verified and eligible to join escrow."
        : `Counterparty account is ${user.accountState}. Resolve account status before creating escrow.`,
      user: {
        id: user.id,
        email: user.email,
        role: user.role,
        accountState: user.accountState,
        emailVerified: Boolean(user.emailVerified),
        kycStatus: user.kycStatus,
      },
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
