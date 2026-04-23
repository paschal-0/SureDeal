import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { encryptString } from "@/lib/encryption";
import { buildTotpUri, createTotpSecret } from "@/lib/totp";
import { getRequestUser } from "@/lib/request-user";

export async function POST(req: NextRequest) {
  try {
    const user = await getRequestUser(req);
    if (!user?.id) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const profile = await db.user.findUnique({
      where: { id: user.id },
      select: { id: true, email: true, mfaEnabled: true },
    });

    if (!profile) {
      return NextResponse.json({ error: "User not found" }, { status: 404 });
    }

    if (profile.mfaEnabled) {
      return NextResponse.json(
        { error: "MFA is already enabled for this account." },
        { status: 409 }
      );
    }

    const secret = createTotpSecret();
    const otpauthUri = buildTotpUri({
      issuer: "SureDeal",
      accountName: profile.email,
      secret,
    });

    await db.user.update({
      where: { id: profile.id },
      data: {
        mfaSecret: encryptString(secret),
        mfaEnabled: false,
      },
    });

    return NextResponse.json({
      message: "MFA setup initialized. Add the secret to your authenticator app.",
      secret,
      otpauthUri,
    });
  } catch {
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}
