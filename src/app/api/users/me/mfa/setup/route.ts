import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { encryptString } from "@/lib/encryption";
import { buildTotpUri, createTotpSecret } from "@/lib/totp";

export async function POST() {
  try {
    const session = await auth();
    if (!session?.user?.id) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const user = await db.user.findUnique({
      where: { id: session.user.id },
      select: { id: true, email: true, mfaEnabled: true },
    });

    if (!user) {
      return NextResponse.json({ error: "User not found" }, { status: 404 });
    }

    if (user.mfaEnabled) {
      return NextResponse.json(
        { error: "MFA is already enabled for this account." },
        { status: 409 }
      );
    }

    const secret = createTotpSecret();
    const otpauthUri = buildTotpUri({
      issuer: "SureDeal",
      accountName: user.email,
      secret,
    });

    await db.user.update({
      where: { id: user.id },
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
