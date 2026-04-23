import { AdminInvitationStatus } from "@prisma/client";
import { NextRequest, NextResponse } from "next/server";
import { invitationRoleLabel } from "@/lib/admin-invitations";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { logger } from "@/lib/logger";
import { hasAdminPermission } from "@/lib/rbac";

export async function GET(
  _req: NextRequest,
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

    const { id } = await params;
    const invitation = await db.adminInvitation.findUnique({
      where: { id },
      include: {
        invitedBy: {
          select: {
            id: true,
            name: true,
            email: true,
          },
        },
        acceptedBy: {
          select: {
            id: true,
            name: true,
            email: true,
          },
        },
        revokedBy: {
          select: {
            id: true,
            name: true,
            email: true,
          },
        },
      },
    });

    if (!invitation) {
      return NextResponse.json({ error: "Invitation not found" }, { status: 404 });
    }

    let status = invitation.status;
    if (
      invitation.status === AdminInvitationStatus.PENDING &&
      invitation.expiresAt &&
      invitation.expiresAt.getTime() <= Date.now()
    ) {
      const expired = await db.adminInvitation.update({
        where: { id: invitation.id },
        data: { status: AdminInvitationStatus.EXPIRED },
      });
      status = expired.status;
    }

    const auditTrail = await db.adminAuditLog.findMany({
      where: {
        targetType: "admin_invitation",
        targetId: invitation.id,
      },
      orderBy: { createdAt: "desc" },
      take: 20,
      include: {
        actor: {
          select: {
            id: true,
            name: true,
            email: true,
          },
        },
      },
    });

    return NextResponse.json({
      invitation: {
        id: invitation.id,
        inviteeEmail: invitation.inviteeEmail,
        targetRole: invitation.targetRole,
        targetRoleLabel: invitationRoleLabel(invitation.targetRole),
        status,
        message: invitation.message,
        expiresAt: invitation.expiresAt?.toISOString() ?? null,
        createdAt: invitation.createdAt.toISOString(),
        lastSentAt: invitation.lastSentAt.toISOString(),
        sendCount: invitation.sendCount,
        invitedBy: invitation.invitedBy,
        acceptedBy: invitation.acceptedBy,
        acceptedAt: invitation.acceptedAt?.toISOString() ?? null,
        revokedBy: invitation.revokedBy,
        revokedAt: invitation.revokedAt?.toISOString() ?? null,
      },
      auditTrail: auditTrail.map((entry) => ({
        id: entry.id,
        action: entry.action,
        createdAt: entry.createdAt.toISOString(),
        actor: entry.actor,
        metadata: entry.metadata,
      })),
    });
  } catch (error) {
    logger.error("Admin invitation detail error", {
      error: error instanceof Error ? error.message : "unknown",
    });
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
