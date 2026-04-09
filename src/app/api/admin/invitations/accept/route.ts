import { AdminInvitationStatus } from "@prisma/client";
import bcrypt from "bcryptjs";
import { NextRequest, NextResponse } from "next/server";
import {
  hashAdminInvitationToken,
  invitationRoleLabel,
  normalizeInvitationEmail,
} from "@/lib/admin-invitations";
import { writeAdminAuditLog } from "@/lib/audit-log";
import { issueEmailVerificationOtp } from "@/lib/auth-tokens";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { logger } from "@/lib/logger";
import { sendEmail } from "@/lib/mailer";
import { consumeRateLimit, getRequestIp } from "@/lib/rate-limit";
import { adminAcceptInvitationSchema } from "@/lib/validations";

const INVITATIONS_ACCEPT_IP_LIMIT = 30;
const INVITATIONS_ACCEPT_IP_WINDOW_MS = 15 * 60 * 1000;
const INVITATIONS_ACCEPT_TOKEN_LIMIT = 12;
const INVITATIONS_ACCEPT_TOKEN_WINDOW_MS = 15 * 60 * 1000;

class InvitationAcceptError extends Error {
  status: number;
  code: string;

  constructor(message: string, status: number, code: string) {
    super(message);
    this.name = "InvitationAcceptError";
    this.status = status;
    this.code = code;
  }
}

function tooManyRequests(message: string, retryAfterMs: number) {
  return NextResponse.json(
    { error: message, code: "RATE_LIMITED" },
    {
      status: 429,
      headers: { "retry-after": Math.ceil(retryAfterMs / 1000).toString() },
    }
  );
}

export async function POST(req: NextRequest) {
  try {
    const ip = getRequestIp(req.headers);
    const ipRateLimit = await consumeRateLimit({
      key: `admin-invitations:accept:ip:${ip}`,
      limit: INVITATIONS_ACCEPT_IP_LIMIT,
      windowMs: INVITATIONS_ACCEPT_IP_WINDOW_MS,
    });
    if (!ipRateLimit.allowed) {
      return tooManyRequests(
        "Too many invitation acceptance attempts. Please try again later.",
        ipRateLimit.retryAfterMs
      );
    }

    const body = await req.json();
    const validated = adminAcceptInvitationSchema.parse(body);
    const tokenHash = hashAdminInvitationToken(validated.token);
    const tokenRateLimit = await consumeRateLimit({
      key: `admin-invitations:accept:token:${tokenHash}:${ip}`,
      limit: INVITATIONS_ACCEPT_TOKEN_LIMIT,
      windowMs: INVITATIONS_ACCEPT_TOKEN_WINDOW_MS,
    });
    if (!tokenRateLimit.allowed) {
      return tooManyRequests(
        "Too many attempts for this invitation token. Please request a fresh invite.",
        tokenRateLimit.retryAfterMs
      );
    }

    const session = await auth();

    let createdUserEmail: string | null = null;

    const result = await db.$transaction(async (tx) => {
      const invitation = await tx.adminInvitation.findUnique({
        where: { tokenHash },
      });

      if (!invitation) {
        throw new InvitationAcceptError("Invalid invitation token.", 404, "INVALID_TOKEN");
      }
      if (invitation.status === AdminInvitationStatus.REVOKED) {
        throw new InvitationAcceptError("Invitation has been revoked.", 400, "REVOKED");
      }
      if (invitation.status === AdminInvitationStatus.ACCEPTED) {
        throw new InvitationAcceptError("Invitation has already been accepted.", 400, "USED");
      }
      if (invitation.expiresAt && invitation.expiresAt.getTime() <= Date.now()) {
        await tx.adminInvitation.update({
          where: { id: invitation.id },
          data: { status: AdminInvitationStatus.EXPIRED },
        });
        throw new InvitationAcceptError("Invitation has expired.", 400, "EXPIRED");
      }

      const inviteeEmail = normalizeInvitationEmail(invitation.inviteeEmail);
      const existingUser = await tx.user.findUnique({
        where: { email: inviteeEmail },
        select: {
          id: true,
          email: true,
          accountState: true,
          emailVerified: true,
        },
      });

      let acceptedById: string;
      let acceptanceType: "existing" | "new";

      if (existingUser) {
        if (!session?.user?.id) {
          throw new InvitationAcceptError(
            "Sign in with the invited email to accept this invitation.",
            409,
            "LOGIN_REQUIRED"
          );
        }

        const sessionUser = await tx.user.findUnique({
          where: { id: session.user.id },
          select: { id: true, email: true },
        });
        if (!sessionUser) {
          throw new InvitationAcceptError("Session expired. Sign in again.", 401, "SESSION_EXPIRED");
        }
        if (normalizeInvitationEmail(sessionUser.email) !== inviteeEmail) {
          throw new InvitationAcceptError(
            "Signed-in account email does not match invitation target email.",
            403,
            "EMAIL_MISMATCH"
          );
        }
        if (existingUser.accountState === "BANNED") {
          throw new InvitationAcceptError(
            "This account is banned and cannot accept invitations.",
            403,
            "ACCOUNT_BANNED"
          );
        }
        if (!existingUser.emailVerified) {
          throw new InvitationAcceptError(
            "Verify your email before accepting an admin invitation on an existing account.",
            409,
            "EMAIL_NOT_VERIFIED"
          );
        }

        await tx.user.update({
          where: { id: existingUser.id },
          data: {
            role: invitation.targetRole,
            accountState: "ACTIVE",
          },
        });

        acceptedById = existingUser.id;
        acceptanceType = "existing";
      } else {
        if (!validated.fullName || !validated.password) {
          throw new InvitationAcceptError(
            "Full name and password are required to create a new account from this invitation.",
            400,
            "NEW_ACCOUNT_FIELDS_REQUIRED"
          );
        }

        const hashedPassword = await bcrypt.hash(validated.password, 12);
        const createdUser = await tx.user.create({
          data: {
            name: validated.fullName,
            email: inviteeEmail,
            password: hashedPassword,
            role: invitation.targetRole,
            accountState: "ACTIVE",
          },
          select: { id: true, email: true },
        });

        createdUserEmail = createdUser.email;
        acceptedById = createdUser.id;
        acceptanceType = "new";
      }

      const acceptedAt = new Date();
      const acceptanceUpdate = await tx.adminInvitation.updateMany({
        where: {
          id: invitation.id,
          status: AdminInvitationStatus.PENDING,
          updatedAt: invitation.updatedAt,
        },
        data: {
          status: AdminInvitationStatus.ACCEPTED,
          acceptedById,
          acceptedAt,
        },
      });

      if (acceptanceUpdate.count !== 1) {
        throw new InvitationAcceptError(
          "Invitation is no longer available. Refresh and request a new invite.",
          409,
          "INVITATION_CONFLICT"
        );
      }

      const acceptedInvitation = await tx.adminInvitation.findUnique({
        where: { id: invitation.id },
        select: {
          id: true,
          inviteeEmail: true,
          targetRole: true,
          status: true,
          acceptedAt: true,
          acceptedById: true,
        },
      });

      if (!acceptedInvitation) {
        throw new InvitationAcceptError("Invitation not found after update.", 404, "INVALID_TOKEN");
      }

      return {
        invitation: acceptedInvitation,
        acceptanceType,
      };
    });

    if (createdUserEmail) {
      const issued = await issueEmailVerificationOtp(createdUserEmail);
      const expiryMinutes = Math.max(
        Math.ceil((issued.expires.getTime() - Date.now()) / 60000),
        1
      );
      try {
        await sendEmail({
          to: createdUserEmail,
          subject: "Your SureDeal verification code",
          text: `Your verification code is: ${issued.code}\nIt expires in ${expiryMinutes} minutes.`,
          html: `<p>Your verification code is: <strong>${issued.code}</strong></p><p>It expires in ${expiryMinutes} minutes.</p>`,
        });
      } catch (mailError) {
        logger.warn("Invitation acceptance email verification dispatch failed", {
          email: createdUserEmail,
          error: mailError instanceof Error ? mailError.message : "unknown",
        });
      }
    }

    await writeAdminAuditLog({
      actorId: session?.user?.id || result.invitation.acceptedById || null,
      action: "admin.invitation.accept",
      targetType: "admin_invitation",
      targetId: result.invitation.id,
      ipAddress: getRequestIp(req.headers),
      userAgent: req.headers.get("user-agent") || undefined,
      metadata: {
        inviteeEmail: result.invitation.inviteeEmail,
        targetRole: result.invitation.targetRole,
        acceptanceType: result.acceptanceType,
      },
    });

    return NextResponse.json({
      message: "Invitation accepted successfully.",
      invitation: {
        id: result.invitation.id,
        status: result.invitation.status,
        targetRole: result.invitation.targetRole,
        targetRoleLabel: invitationRoleLabel(result.invitation.targetRole),
        acceptedAt: result.invitation.acceptedAt?.toISOString() ?? null,
      },
      acceptanceType: result.acceptanceType,
      verificationRequired: result.acceptanceType === "new",
    });
  } catch (error) {
    if (error instanceof Error && error.name === "ZodError") {
      return NextResponse.json(
        { error: "Validation failed", details: error },
        { status: 400 }
      );
    }
    if (error instanceof InvitationAcceptError) {
      return NextResponse.json(
        { error: error.message, code: error.code },
        { status: error.status }
      );
    }
    logger.error("Admin invitation accept error", {
      error: error instanceof Error ? error.message : "unknown",
    });
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}
