import { AdminInvitationStatus } from "@prisma/client";
import { NextRequest, NextResponse } from "next/server";
import {
  generateAdminInvitationToken,
  hashAdminInvitationToken,
  invitationRoleLabel,
} from "@/lib/admin-invitations";
import { writeAdminAuditLog } from "@/lib/audit-log";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { logger } from "@/lib/logger";
import { sendEmail } from "@/lib/mailer";
import { consumeRateLimit, getRequestIp } from "@/lib/rate-limit";
import { hasAdminPermission } from "@/lib/rbac";

const DEFAULT_EXPIRY_HOURS = 72;
const INVITATIONS_RESEND_LIMIT = 20;
const INVITATIONS_RESEND_WINDOW_MS = 15 * 60 * 1000;

function tooManyRequests(retryAfterMs: number) {
  return NextResponse.json(
    { error: "Too many invitation resend attempts. Please try again later." },
    {
      status: 429,
      headers: { "retry-after": Math.ceil(retryAfterMs / 1000).toString() },
    }
  );
}

function invitationAcceptUrl(req: NextRequest, token: string) {
  const envBase =
    process.env.APP_BASE_URL?.trim() || process.env.NEXTAUTH_URL?.trim() || "";
  const base = envBase || req.nextUrl.origin;
  const normalizedBase = base.endsWith("/") ? base.slice(0, -1) : base;
  return `${normalizedBase}/auth/admin-invite/accept?token=${encodeURIComponent(token)}`;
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
      key: `admin-invitations:resend:${session.user.id}:${ip}`,
      limit: INVITATIONS_RESEND_LIMIT,
      windowMs: INVITATIONS_RESEND_WINDOW_MS,
    });
    if (!rateLimit.allowed) {
      return tooManyRequests(rateLimit.retryAfterMs);
    }

    const body = (await req.json().catch(() => ({}))) as { notify?: boolean };
    const notify = body.notify !== false;
    const { id } = await params;

    const invitation = await db.adminInvitation.findUnique({
      where: { id },
      select: {
        id: true,
        inviteeEmail: true,
        targetRole: true,
        status: true,
        expiresAt: true,
        sendCount: true,
        updatedAt: true,
      },
    });

    if (!invitation) {
      return NextResponse.json({ error: "Invitation not found" }, { status: 404 });
    }
    if (invitation.status === AdminInvitationStatus.ACCEPTED) {
      return NextResponse.json(
        { error: "Accepted invitations cannot be resent" },
        { status: 400 }
      );
    }
    if (invitation.status === AdminInvitationStatus.REVOKED) {
      return NextResponse.json(
        { error: "Revoked invitations cannot be resent" },
        { status: 400 }
      );
    }

    const token = generateAdminInvitationToken();
    const tokenHash = hashAdminInvitationToken(token);
    const now = new Date();
    const nextExpiry =
      invitation.expiresAt === null
        ? null
        : new Date(now.getTime() + DEFAULT_EXPIRY_HOURS * 60 * 60 * 1000);

    const resendUpdate = await db.adminInvitation.updateMany({
      where: {
        id,
        status: invitation.status,
        updatedAt: invitation.updatedAt,
      },
      data: {
        tokenHash,
        status: AdminInvitationStatus.PENDING,
        lastSentAt: now,
        expiresAt: nextExpiry,
        sendCount: invitation.sendCount + 1,
      },
    });

    if (resendUpdate.count !== 1) {
      return NextResponse.json(
        { error: "Invitation state changed. Refresh and retry." },
        { status: 409 }
      );
    }

    const updated = await db.adminInvitation.findUnique({
      where: { id },
      select: {
        id: true,
        inviteeEmail: true,
        targetRole: true,
        status: true,
        expiresAt: true,
        sendCount: true,
        lastSentAt: true,
      },
    });

    if (!updated) {
      return NextResponse.json({ error: "Invitation not found" }, { status: 404 });
    }

    const link = invitationAcceptUrl(req, token);
    if (notify) {
      try {
        await sendEmail({
          to: updated.inviteeEmail,
          subject: "Your SureDeal admin invite has been refreshed",
          text: `Your ${invitationRoleLabel(
            updated.targetRole
          )} invite link was refreshed.\n\nAccept invitation: ${link}`,
          html: `<p>Your ${invitationRoleLabel(
            updated.targetRole
          )} invite link was refreshed.</p><p><a href="${link}">Accept invitation</a></p>`,
        });
      } catch (mailError) {
        logger.warn("Admin invitation resend email failed", {
          invitationId: updated.id,
          email: updated.inviteeEmail,
          error: mailError instanceof Error ? mailError.message : "unknown",
        });
      }
    }

    await writeAdminAuditLog({
      actorId: session.user.id,
      action: "admin.invitation.resend",
      targetType: "admin_invitation",
      targetId: updated.id,
      ipAddress: getRequestIp(req.headers),
      userAgent: req.headers.get("user-agent") || undefined,
      metadata: {
        notify,
        sendCount: updated.sendCount,
        expiresAt: updated.expiresAt?.toISOString() ?? null,
      },
    });

    return NextResponse.json({
      message: notify ? "Invitation resent" : "Invitation link refreshed",
      invitation: {
        id: updated.id,
        status: updated.status,
        sendCount: updated.sendCount,
        sentAt: updated.lastSentAt.toISOString(),
        expiresAt: updated.expiresAt?.toISOString() ?? null,
        link,
      },
    });
  } catch (error) {
    logger.error("Admin invitation resend error", {
      error: error instanceof Error ? error.message : "unknown",
    });
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}
