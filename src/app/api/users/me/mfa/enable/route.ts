import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { decryptNullable } from "@/lib/encryption";
import { verifyTotpCode } from "@/lib/totp";

const enableMfaSchema = z.object({
  code: z.string().regex(/^\d{6}$/, "Code must be 6 digits"),
});

export async function POST(req: NextRequest) {
  try {
    const session = await auth();
    if (!session?.user?.id) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const body = await req.json();
    const validated = enableMfaSchema.parse(body);

    const user = await db.user.findUnique({
      where: { id: session.user.id },
      select: { id: true, mfaSecret: true },
    });

    const secret = decryptNullable(user?.mfaSecret || null);
    if (!user || !secret) {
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
      where: { id: user.id },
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
