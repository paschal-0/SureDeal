import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getCurrentKycSessionForUser, recordKycSessionCreated } from "@/lib/kyc-flow";
import { createKycVerificationSession } from "@/lib/kyc-provider";
import { encryptString } from "@/lib/encryption";
import { startKycSessionSchema } from "@/lib/validations";
import { logger } from "@/lib/logger";
import { getRequestUser } from "@/lib/request-user";

export async function GET(req: NextRequest) {
  try {
    const user = await getRequestUser(req);
    if (!user?.id) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const profile = await db.user.findUnique({
      where: { id: user.id },
      select: { id: true, kycStatus: true },
    });
    if (!profile) {
      return NextResponse.json({ error: "User not found" }, { status: 404 });
    }

    const currentSession = await getCurrentKycSessionForUser(profile.id);
    return NextResponse.json({
      userId: profile.id,
      kycStatus: profile.kycStatus,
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
    const user = await getRequestUser(req);
    if (!user?.id) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const profile = await db.user.findUnique({
      where: { id: user.id },
      select: {
        id: true,
        name: true,
        email: true,
        kycStatus: true,
      },
    });
    if (!profile) {
      return NextResponse.json({ error: "User not found" }, { status: 404 });
    }

    if (profile.kycStatus === "VERIFIED") {
      return NextResponse.json(
        {
          message: "KYC is already verified.",
          kycStatus: profile.kycStatus,
        },
        { status: 200 }
      );
    }

    const body = await req.json();
    const validated = startKycSessionSchema.parse(body);

    const providerSession = await createKycVerificationSession({
      userId: profile.id,
      email: profile.email,
      fullName: profile.name,
      bvn: validated.bvn,
      documentType: validated.documentType,
    });

    await db.user.update({
      where: { id: profile.id },
      data: {
        kycStatus: "PENDING",
        bvn: encryptString(validated.bvn),
      },
    });

    await recordKycSessionCreated({
      actorId: profile.id,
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
