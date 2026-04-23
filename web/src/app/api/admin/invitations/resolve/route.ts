import { AdminInvitationStatus } from "@prisma/client";
import { NextRequest, NextResponse } from "next/server";
import {
  hashAdminInvitationToken,
  invitationRoleLabel,
  normalizeInvitationEmail,
  resolveInvitationState,
} from "@/lib/admin-invitations";
import { db } from "@/lib/db";
import { logger } from "@/lib/logger";
import { consumeRateLimit, getRequestIp } from "@/lib/rate-limit";
import { adminInvitationTokenSchema } from "@/lib/validations";

const INVITATIONS_RESOLVE_LIMIT = 60;
const INVITATIONS_RESOLVE_WINDOW_MS = 15 * 60 * 1000;

function tooManyRequests(retryAfterMs: number) {
  return NextResponse.json(
    { error: "Too many invitation lookups. Please try again later." },
    {
      status: 429,
      headers: { "retry-after": Math.ceil(retryAfterMs / 1000).toString() },
    }
  );
}

export async function GET(req: NextRequest) {
  try {
    const ip = getRequestIp(req.headers);
    const ipRateLimit = await consumeRateLimit({
      key: `admin-invitations:resolve:${ip}`,
      limit: INVITATIONS_RESOLVE_LIMIT,
      windowMs: INVITATIONS_RESOLVE_WINDOW_MS,
    });
    if (!ipRateLimit.allowed) {
      return tooManyRequests(ipRateLimit.retryAfterMs);
    }

    const tokenParam = req.nextUrl.searchParams.get("token") || "";
    const validated = adminInvitationTokenSchema.parse({ token: tokenParam });
    const tokenHash = hashAdminInvitationToken(validated.token);

    const invitation = await db.adminInvitation.findUnique({
      where: { tokenHash },
      include: {
        invitedBy: {
          select: {
            name: true,
            email: true,
            image: true,
          },
        },
      },
    });

    if (!invitation) {
      return NextResponse.json({ state: "invalid" as const, invite: null });
    }

    if (
      invitation.status === AdminInvitationStatus.PENDING &&
      invitation.expiresAt &&
      invitation.expiresAt.getTime() <= Date.now()
    ) {
      await db.adminInvitation.update({
        where: { id: invitation.id },
        data: { status: AdminInvitationStatus.EXPIRED },
      });
      invitation.status = AdminInvitationStatus.EXPIRED;
    }

    const existingUser = await db.user.findUnique({
      where: { email: normalizeInvitationEmail(invitation.inviteeEmail) },
      select: { id: true },
    });

    const state = resolveInvitationState({
      invitation: {
        status: invitation.status,
        expiresAt: invitation.expiresAt,
      },
      existingUserId: existingUser?.id,
    });

    return NextResponse.json({
      state,
      invite: {
        token: validated.token,
        id: invitation.id,
        inviterName: invitation.invitedBy.name || invitation.invitedBy.email,
        inviterAvatar: invitation.invitedBy.image || "",
        inviteeEmail: invitation.inviteeEmail,
        roleLabel: invitationRoleLabel(invitation.targetRole),
        role: invitation.targetRole,
        inviteReference: invitation.id.slice(-10).toUpperCase(),
        expiresAt: invitation.expiresAt?.toISOString() ?? null,
        status: invitation.status,
      },
    });
  } catch (error) {
    if (error instanceof Error && error.name === "ZodError") {
      return NextResponse.json({ state: "invalid" as const, invite: null });
    }
    logger.error("Admin invitation resolve error", {
      error: error instanceof Error ? error.message : "unknown",
    });
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}
