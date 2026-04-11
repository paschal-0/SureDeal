import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { getCurrentKycSessionForUser, recordKycSessionCreated } from "@/lib/kyc-flow";
import { createKycVerificationSession } from "@/lib/kyc-provider";
import { encryptString } from "@/lib/encryption";
import { startKycSessionSchema } from "@/lib/validations";
import { logger } from "@/lib/logger";

export async function GET() {
  try {
    const session = await auth();
    if (!session?.user?.id) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const user = await db.user.findUnique({
      where: { id: session.user.id },
      select: { id: true, kycStatus: true },
    });
    if (!user) {
      return NextResponse.json({ error: "User not found" }, { status: 404 });
    }

    const currentSession = await getCurrentKycSessionForUser(user.id);
    return NextResponse.json({
      userId: user.id,
      kycStatus: user.kycStatus,
      session: currentSession,
    });
  } catch (error) {
    logger.error("Get KYC session error", {
      error: error instanceof Error ? error.message : "unknown",
    });
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const session = await auth();
    if (!session?.user?.id) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const user = await db.user.findUnique({
      where: { id: session.user.id },
      select: {
        id: true,
        name: true,
        email: true,
        kycStatus: true,
      },
    });
    if (!user) {
      return NextResponse.json({ error: "User not found" }, { status: 404 });
    }

    if (user.kycStatus === "VERIFIED") {
      return NextResponse.json(
        {
          message: "KYC is already verified.",
          kycStatus: user.kycStatus,
        },
        { status: 200 }
      );
    }

    const body = await req.json();
    const validated = startKycSessionSchema.parse(body);

    const providerSession = await createKycVerificationSession({
      userId: user.id,
      email: user.email,
      fullName: user.name,
      bvn: validated.bvn,
      documentType: validated.documentType,
    });

    await db.user.update({
      where: { id: user.id },
      data: {
        kycStatus: "PENDING",
        bvn: encryptString(validated.bvn),
      },
    });

    await recordKycSessionCreated({
      actorId: user.id,
      provider: providerSession.provider,
      sessionId: providerSession.sessionId,
      iframeUrl: providerSession.iframeUrl,
      reference: providerSession.reference,
      expiresAt: providerSession.expiresAt,
      bvn: validated.bvn,
      documentType: validated.documentType,
    });

    return NextResponse.json(
      {
        message: "KYC verification session created.",
        kycStatus: "PENDING",
        session: providerSession,
      },
      { status: 201 }
    );
  } catch (error) {
    if (error instanceof Error && error.name === "ZodError") {
      return NextResponse.json(
        { error: "Validation failed", details: error },
        { status: 400 }
      );
    }
    logger.error("Create KYC session error", {
      error: error instanceof Error ? error.message : "unknown",
    });
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Internal server error" },
      { status: 500 }
    );
  }
}
