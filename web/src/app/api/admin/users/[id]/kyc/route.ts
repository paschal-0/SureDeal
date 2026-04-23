import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { notifyUsers } from "@/lib/notifications";
import { hasAdminPermission } from "@/lib/rbac";
import { writeAdminAuditLog } from "@/lib/audit-log";
import { adminUpdateKycSchema } from "@/lib/validations";
import { logger } from "@/lib/logger";

export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const session = await auth();
    if (!session?.user?.id) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    if (!hasAdminPermission(session.user.role, "KYC_MANAGE")) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const { id } = await params;
    const body = await req.json();
    const validated = adminUpdateKycSchema.parse({
      ...body,
      userId: id,
    });

    const existingUser = await db.user.findUnique({
      where: { id },
      select: {
        id: true,
        name: true,
        email: true,
        kycStatus: true,
      },
    });

    if (!existingUser) {
      return NextResponse.json({ error: "User not found" }, { status: 404 });
    }

    const updatedUser = await db.user.update({
      where: { id },
      data: {
        kycStatus: validated.kycStatus,
      },
      select: {
        id: true,
        name: true,
        email: true,
        kycStatus: true,
      },
    });

    await writeAdminAuditLog({
      actorId: session.user.id,
      action: "admin.kyc.update",
      targetType: "user",
      targetId: updatedUser.id,
      ipAddress:
        req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
        req.headers.get("x-real-ip") ||
        "unknown",
      userAgent: req.headers.get("user-agent") || undefined,
      metadata: {
        fromStatus: existingUser.kycStatus,
        toStatus: updatedUser.kycStatus,
        notes: validated.notes,
      },
    });

    if (
      existingUser.kycStatus !== updatedUser.kycStatus &&
      (updatedUser.kycStatus === "VERIFIED" || updatedUser.kycStatus === "REJECTED")
    ) {
      await notifyUsers([
        {
          userId: updatedUser.id,
          type: updatedUser.kycStatus === "VERIFIED" ? "KYC_APPROVED" : "KYC_REJECTED",
          title:
            updatedUser.kycStatus === "VERIFIED"
              ? "KYC verified"
              : "KYC update required",
          message:
            updatedUser.kycStatus === "VERIFIED"
              ? "Your KYC has been approved. You can now create high-value escrows."
              : "Your KYC was rejected. Please review your documents and resubmit.",
          link: "/dashboard/settings",
          metadata: {
            reviewedBy: session.user.id,
            notes: validated.notes,
          },
        },
      ]);
    }

    return NextResponse.json({
      message: "KYC status updated",
      user: updatedUser,
    });
  } catch (error) {
    if (error instanceof Error && error.name === "ZodError") {
      return NextResponse.json(
        { error: "Validation failed", details: error },
        { status: 400 }
      );
    }

    logger.error("Admin KYC update error", {
      error: error instanceof Error ? error.message : "unknown",
    });
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}
