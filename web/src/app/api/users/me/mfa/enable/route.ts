import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { decryptNullable } from "@/lib/encryption";
import { getRequestUser } from "@/lib/request-user";
import { verifyTotpCode } from "@/lib/totp";

const enableMfaSchema = z.object({
  code: z.string().regex(/^\d{6}$/, "Code must be 6 digits"),
});

export async function POST(req: NextRequest) {
  try {
    const requestUser = await getRequestUser(req);
    if (!requestUser?.id) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const body = await req.json();
    const validated = enableMfaSchema.parse(body);

    const profile = await db.user.findUnique({
      where: { id: requestUser.id },
      select: { id: true, mfaSecret: true },
    });

    const secret = decryptNullable(profile?.mfaSecret || null);
    if (!profile || !secret) {
      return NextResponse.json(
        { error: "Run MFA setup first before enabling." },
        { status: 400 }
      );
    }

    if (!verifyTotpCode(secret, validated.code)) {
      return NextResponse.json(
        { error: "Invalid MFA code." },
        { status: 400 }
      );
    }

    await db.user.update({
      where: { id: profile.id },
      data: {
        mfaEnabled: true,
        mfaEnabledAt: new Date(),
      },
    });

    return NextResponse.json({ message: "MFA enabled successfully." });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json(
        { error: "Validation failed", details: error.flatten() },
        { status: 400 }
      );
    }

    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}
