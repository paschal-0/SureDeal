import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { decryptNullable, encryptString } from "@/lib/encryption";
import { updateProfileSchema } from "@/lib/validations";
import { logger } from "@/lib/logger";
import { NIGERIAN_BANKS, resolveBankAccount } from "@/lib/payments";
import { getRequestUser } from "@/lib/request-user";

export async function GET(req: NextRequest) {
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
        bio: true,
        email: true,
        phone: true,
        role: true,
        kycStatus: true,
        mfaEnabled: true,
        bankName: true,
        bankAccountNo: true,
        bankAccountName: true,
        bankCode: true,
        createdAt: true,
      },
    });

    if (!profile) {
      return NextResponse.json({ error: "User not found" }, { status: 404 });
    }

    return NextResponse.json({
      user: {
        ...profile,
        bankAccountNo: decryptNullable(profile.bankAccountNo),
        bankAccountName: decryptNullable(profile.bankAccountName),
      },
    });
  } catch (error) {
    logger.error("Get profile error", {
      error: error instanceof Error ? error.message : "unknown",
    });
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const requestUser = await getRequestUser(req);
    if (!requestUser?.id) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const body = await req.json();
    const validated = updateProfileSchema.parse(body);

    if (validated.phone) {
      const existingPhoneUser = await db.user.findFirst({
        where: {
          phone: validated.phone,
          id: { not: requestUser.id },
        },
        select: { id: true },
      });

      if (existingPhoneUser) {
        return NextResponse.json(
          { error: "Phone number is already in use" },
          { status: 409 }
        );
      }
    }

    let bankUpdate: {
      bankName?: string;
      bankCode?: string;
      bankAccountNo?: string;
      bankAccountName?: string;
    } = {};

    if (validated.bankCode && validated.bankAccountNo) {
      const bank = NIGERIAN_BANKS.find((item) => item.code === validated.bankCode);
      if (!bank) {
        return NextResponse.json({ error: "Invalid bank code" }, { status: 400 });
      }

      try {
        const resolved = await resolveBankAccount({
          accountNumber: validated.bankAccountNo,
          bankCode: validated.bankCode,
        });

        bankUpdate = {
          bankCode: validated.bankCode,
          bankName: bank.name,
          bankAccountNo: encryptString(validated.bankAccountNo),
          bankAccountName: encryptString(resolved.accountName),
        };
      } catch (error) {
        logger.error("Bank account verification failed", {
          userId: requestUser.id,
          bankCode: validated.bankCode,
          error: error instanceof Error ? error.message : "unknown",
        });
        return NextResponse.json(
          { error: "Unable to verify bank account details" },
          { status: 400 }
        );
      }
    }

    const updatedUser = await db.user.update({
      where: { id: requestUser.id },
      data: {
        name: validated.name,
        bio: validated.bio,
        phone: validated.phone,
        ...bankUpdate,
      },
      select: {
        id: true,
        name: true,
        bio: true,
        email: true,
        phone: true,
        role: true,
        kycStatus: true,
        mfaEnabled: true,
        bankName: true,
        bankAccountNo: true,
        bankAccountName: true,
        bankCode: true,
      },
    });

    return NextResponse.json({
      message: "Profile updated",
      user: {
        ...updatedUser,
        bankAccountNo: decryptNullable(updatedUser.bankAccountNo),
        bankAccountName: decryptNullable(updatedUser.bankAccountName),
      },
    });
  } catch (error) {
    if (error instanceof Error && error.name === "ZodError") {
      return NextResponse.json(
        { error: "Validation failed", details: error },
        { status: 400 }
      );
    }

    logger.error("Update profile error", {
      error: error instanceof Error ? error.message : "unknown",
    });
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}
