import { AdminInvitationStatus } from "@prisma/client";
import { NextRequest, NextResponse } from "next/server";
import { writeAdminAuditLog } from "@/lib/audit-log";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { logger } from "@/lib/logger";
import { consumeRateLimit, getRequestIp } from "@/lib/rate-limit";
import { hasAdminPermission } from "@/lib/rbac";

const INVITATIONS_REVOKE_LIMIT = 30;
const INVITATIONS_REVOKE_WINDOW_MS = 15 * 60 * 1000;

function tooManyRequests(retryAfterMs: number) {
  return NextResponse.json(
    { error: "Too many invitation revoke attempts. Please try again later." },
    {
      status: 429,
      headers: { "retry-after": Math.ceil(retryAfterMs / 1000).toString() },
    }
  );
}

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const session = await auth();
    if (!session?.user?.id) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    if (!hasAdminPermission(session.user.role, "MANAGE_INVITATIONS")) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const ip = getRequestIp(req.headers);
    const rateLimit = await consumeRateLimit({
      key: `admin-invitations:revoke:${session.user.id}:${ip}`,
      limit: INVITATIONS_REVOKE_LIMIT,
      windowMs: INVITATIONS_REVOKE_WINDOW_MS,
    });
    if (!rateLimit.allowed) {
      return tooManyRequests(rateLimit.retryAfterMs);
    }

    const { id } = await params;

    const invitation = await db.adminInvitation.findUnique({
      where: { id },
      select: {
        id: true,
        status: true,
        updatedAt: true,
      },
    });

    if (!invitation) {
      return NextResponse.json({ error: "Invitation not found" }, { status: 404 });
    }

    if (invitation.status === AdminInvitationStatus.ACCEPTED) {
      return NextResponse.json(
        { error: "Accepted invitations cannot be revoked" },
        { status: 400 }
      );
    }
    if (invitation.status === AdminInvitationStatus.REVOKED) {
      return NextResponse.json({ message: "Invitation already revoked" });
    }

    const revokeUpdate = await db.adminInvitation.updateMany({
      where: {
        id,
        status: invitation.status,
        updatedAt: invitation.updatedAt,
      },
      data: {
        status: AdminInvitationStatus.REVOKED,
        revokedById: session.user.id,
        revokedAt: new Date(),
      },
    });

    if (revokeUpdate.count !== 1) {
      return NextResponse.json(
        { error: "Invitation state changed. Refresh and retry." },
        { status: 409 }
      );
    }

    const updated = await db.adminInvitation.findUnique({
      where: { id },
      select: {
        id: true,
        status: true,
        revokedAt: true,
      },
    });

    if (!updated) {
      return NextResponse.json({ error: "Invitation not found" }, { status: 404 });
    }

    await writeAdminAuditLog({
      actorId: session.user.id,
      action: "admin.invitation.revoke",
      targetType: "admin_invitation",
      targetId: updated.id,
      ipAddress: getRequestIp(req.headers),
      userAgent: req.headers.get("user-agent") || undefined,
    });

    return NextResponse.json({
      message: "Invitation revoked",
      invitation: {
        id: updated.id,
        status: updated.status,
        revokedAt: updated.revokedAt?.toISOString() ?? null,
      },
    });
  } catch (error) {
    logger.error("Admin invitation revoke error", {
      error: error instanceof Error ? error.message : "unknown",
    });
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}
