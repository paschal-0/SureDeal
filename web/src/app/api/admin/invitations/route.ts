import { AdminInvitationStatus, Prisma, UserRole } from "@prisma/client";
import { NextRequest, NextResponse } from "next/server";
import {
  generateAdminInvitationToken,
  hashAdminInvitationToken,
  invitationRoleLabel,
  normalizeInvitationEmail,
} from "@/lib/admin-invitations";
import { writeAdminAuditLog } from "@/lib/audit-log";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { logger } from "@/lib/logger";
import { sendEmail } from "@/lib/mailer";
import { consumeRateLimit, getRequestIp } from "@/lib/rate-limit";
import { hasAdminPermission } from "@/lib/rbac";
import { adminCreateInvitationSchema } from "@/lib/validations";

const DEFAULT_INVITE_EXPIRY_HOURS = 72;
const PAGE_SIZE = 20;
const INVITATIONS_LIST_LIMIT = 120;
const INVITATIONS_LIST_WINDOW_MS = 60 * 1000;
const INVITATIONS_CREATE_LIMIT = 15;
const INVITATIONS_CREATE_WINDOW_MS = 15 * 60 * 1000;

function tooManyRequests(message: string, retryAfterMs: number) {
  return NextResponse.json(
    { error: message },
    {
      status: 429,
      headers: {
        "retry-after": Math.ceil(retryAfterMs / 1000).toString(),
      },
    }
  );
}

function roleRank(role: UserRole) {
  if (role === UserRole.SUPER_ADMIN || role === UserRole.ADMIN) return 3;
  if (role === UserRole.OPS_ADMIN || role === UserRole.TRUST_ADMIN) return 2;
  return 1;
}

function parseStatus(value: string | null): AdminInvitationStatus | "ALL" {
  if (value === AdminInvitationStatus.PENDING) return AdminInvitationStatus.PENDING;
  if (value === AdminInvitationStatus.ACCEPTED) return AdminInvitationStatus.ACCEPTED;
  if (value === AdminInvitationStatus.EXPIRED) return AdminInvitationStatus.EXPIRED;
  if (value === AdminInvitationStatus.REVOKED) return AdminInvitationStatus.REVOKED;
  return "ALL";
}

function parseRole(value: string | null): UserRole | "ALL" {
  if (value === UserRole.TRUST_ADMIN) return UserRole.TRUST_ADMIN;
  if (value === UserRole.OPS_ADMIN) return UserRole.OPS_ADMIN;
  if (value === UserRole.SUPER_ADMIN) return UserRole.SUPER_ADMIN;
  return "ALL";
}

function parseWindowDays(value: string | null): number | null {
  if (!value) return null;
  const parsed = Number.parseInt(value, 10);
  if (!Number.isFinite(parsed) || parsed <= 0) return null;
  return Math.min(parsed, 365);
}

function invitationAcceptUrl(req: NextRequest, token: string) {
  const envBase =
    process.env.APP_BASE_URL?.trim() || process.env.NEXTAUTH_URL?.trim() || "";
  const base = envBase || req.nextUrl.origin;
  const normalizedBase = base.endsWith("/") ? base.slice(0, -1) : base;
  return `${normalizedBase}/auth/admin-invite/accept?token=${encodeURIComponent(token)}`;
}

async function markExpiredInvites() {
  await db.adminInvitation.updateMany({
    where: {
      status: AdminInvitationStatus.PENDING,
      expiresAt: { lte: new Date() },
    },
    data: { status: AdminInvitationStatus.EXPIRED },
  });
}

export async function GET(req: NextRequest) {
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
      key: `admin-invitations:list:${session.user.id}:${ip}`,
      limit: INVITATIONS_LIST_LIMIT,
      windowMs: INVITATIONS_LIST_WINDOW_MS,
    });
    if (!rateLimit.allowed) {
      return tooManyRequests(
        "Too many invitation list requests. Please try again shortly.",
        rateLimit.retryAfterMs
      );
    }

    await markExpiredInvites();

    const search = req.nextUrl.searchParams;
    const q = (search.get("q") || "").trim().slice(0, 120);
    const statusFilter = parseStatus(search.get("status"));
    const roleFilter = parseRole(search.get("role"));
    const windowDays = parseWindowDays(search.get("windowDays"));
    const pageRaw = Number.parseInt(search.get("page") || "1", 10);
    const page = Number.isFinite(pageRaw) && pageRaw > 0 ? pageRaw : 1;
    const skip = (page - 1) * PAGE_SIZE;

    const whereParts: Prisma.AdminInvitationWhereInput[] = [];
    if (q) {
      whereParts.push({
        OR: [
          { id: { contains: q, mode: "insensitive" } },
          { inviteeEmail: { contains: q, mode: "insensitive" } },
          { invitedBy: { name: { contains: q, mode: "insensitive" } } },
          { invitedBy: { email: { contains: q, mode: "insensitive" } } },
        ],
      });
    }
    if (statusFilter !== "ALL") whereParts.push({ status: statusFilter });
    if (roleFilter !== "ALL") whereParts.push({ targetRole: roleFilter });
    if (windowDays) {
      whereParts.push({
        createdAt: {
          gte: new Date(Date.now() - windowDays * 24 * 60 * 60 * 1000),
        },
      });
    }

    const where: Prisma.AdminInvitationWhereInput =
      whereParts.length > 0 ? { AND: whereParts } : {};

    const [rows, total, pending, revoked, accepted] = await Promise.all([
      db.adminInvitation.findMany({
        where,
        orderBy: [{ createdAt: "desc" }],
        skip,
        take: PAGE_SIZE,
        select: {
          id: true,
          inviteeEmail: true,
          targetRole: true,
          status: true,
          createdAt: true,
          lastSentAt: true,
          expiresAt: true,
          sendCount: true,
          invitedBy: {
            select: {
              id: true,
              name: true,
              email: true,
            },
          },
          acceptedAt: true,
          revokedAt: true,
        },
      }),
      db.adminInvitation.count({ where }),
      db.adminInvitation.count({
        where: {
          status: AdminInvitationStatus.PENDING,
          expiresAt: { gt: new Date() },
        },
      }),
      db.adminInvitation.count({
        where: { status: AdminInvitationStatus.REVOKED },
      }),
      db.adminInvitation.count({
        where: { status: AdminInvitationStatus.ACCEPTED },
      }),
    ]);

    const activeLinks = pending;
    const acceptanceRate =
      total > 0 ? Math.round((accepted / total) * 100) : 0;
    const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));

    return NextResponse.json({
      items: rows.map((row) => ({
        id: row.id,
        inviteeEmail: row.inviteeEmail,
        targetRole: row.targetRole,
        targetRoleLabel: invitationRoleLabel(row.targetRole),
        invitedBy: row.invitedBy.name || row.invitedBy.email,
        invitedByEmail: row.invitedBy.email,
        status: row.status,
        sentAt: row.lastSentAt.toISOString(),
        createdAt: row.createdAt.toISOString(),
        expiresAt: row.expiresAt?.toISOString() ?? null,
        sendCount: row.sendCount,
        acceptedAt: row.acceptedAt?.toISOString() ?? null,
        revokedAt: row.revokedAt?.toISOString() ?? null,
      })),
      pagination: {
        page,
        pageSize: PAGE_SIZE,
        total,
        totalPages,
      },
      stats: {
        activeLinks,
        pending,
        revoked,
        accepted,
        acceptanceRate,
      },
    });
  } catch (error) {
    logger.error("Admin invitations list error", {
      error: error instanceof Error ? error.message : "unknown",
    });
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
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
      key: `admin-invitations:create:${session.user.id}:${ip}`,
      limit: INVITATIONS_CREATE_LIMIT,
      windowMs: INVITATIONS_CREATE_WINDOW_MS,
    });
    if (!rateLimit.allowed) {
      return tooManyRequests(
        "Too many invitation create requests. Please wait before trying again.",
        rateLimit.retryAfterMs
      );
    }

    const body = await req.json();
    const validated = adminCreateInvitationSchema.parse({
      ...body,
      expiryHours:
        body?.expiryHours === null || typeof body?.expiryHours === "number"
          ? body.expiryHours
          : undefined,
    });

    const inviteeEmail = normalizeInvitationEmail(validated.email);
    const expiresAt =
      validated.expiryHours === null
        ? null
        : new Date(
            Date.now() +
              (validated.expiryHours ?? DEFAULT_INVITE_EXPIRY_HOURS) *
                60 *
                60 *
                1000
          );

    const [existingUser, pendingInvites] = await Promise.all([
      db.user.findUnique({
        where: { email: inviteeEmail },
        select: { id: true, email: true, role: true },
      }),
      db.adminInvitation.findMany({
        where: {
          inviteeEmail,
          status: AdminInvitationStatus.PENDING,
          OR: [{ expiresAt: null }, { expiresAt: { gt: new Date() } }],
        },
        select: { id: true, targetRole: true },
        orderBy: { createdAt: "desc" },
      }),
    ]);

    if (
      existingUser &&
      roleRank(existingUser.role) >= roleRank(validated.role as UserRole)
    ) {
      return NextResponse.json(
        {
          error: `User already has ${invitationRoleLabel(existingUser.role)} access or higher.`,
        },
        { status: 409 }
      );
    }

    const pendingEqualOrHigher = pendingInvites.find(
      (invite) =>
        roleRank(invite.targetRole) >= roleRank(validated.role as UserRole)
    );
    if (pendingEqualOrHigher) {
      return NextResponse.json(
        {
          error:
            "A pending invite with equal or higher access already exists for this email.",
        },
        { status: 409 }
      );
    }

    const token = generateAdminInvitationToken();
    const tokenHash = hashAdminInvitationToken(token);

    const invitation = await db.adminInvitation.create({
      data: {
        inviteeEmail,
        targetRole: validated.role as UserRole,
        tokenHash,
        expiresAt,
        message: validated.message,
        invitedById: session.user.id,
        lastSentAt: new Date(),
      },
      select: {
        id: true,
        inviteeEmail: true,
        targetRole: true,
        status: true,
        expiresAt: true,
        message: true,
        createdAt: true,
        lastSentAt: true,
      },
    });

    const link = invitationAcceptUrl(req, token);
    try {
      await sendEmail({
        to: inviteeEmail,
        subject: "You have been invited to SureDeal Admin",
        text: `You have been invited as ${invitationRoleLabel(
          invitation.targetRole
        )}.\n\nAccept invitation: ${link}\n\n${
          invitation.expiresAt
            ? `This link expires on ${invitation.expiresAt.toISOString()}.`
            : "This invite does not expire."
        }`,
        html: `
          <p>You have been invited to SureDeal admin as <strong>${invitationRoleLabel(
            invitation.targetRole
          )}</strong>.</p>
          <p><a href="${link}">Accept invitation</a></p>
          <p>${
            invitation.expiresAt
              ? `This invite expires on ${invitation.expiresAt.toISOString()}.`
              : "This invite does not expire."
          }</p>
        `,
      });
    } catch (mailError) {
      logger.warn("Admin invite email dispatch failed", {
        invitationId: invitation.id,
        email: inviteeEmail,
        error: mailError instanceof Error ? mailError.message : "unknown",
      });
    }

    await writeAdminAuditLog({
      actorId: session.user.id,
      action: "admin.invitation.create",
      targetType: "admin_invitation",
      targetId: invitation.id,
      ipAddress: getRequestIp(req.headers),
      userAgent: req.headers.get("user-agent") || undefined,
      metadata: {
        inviteeEmail,
        targetRole: invitation.targetRole,
        expiresAt: invitation.expiresAt?.toISOString() ?? null,
      },
    });

    return NextResponse.json(
      {
        message: "Invitation created",
        invitation: {
          id: invitation.id,
          inviteeEmail: invitation.inviteeEmail,
          targetRole: invitation.targetRole,
          status: invitation.status,
          expiresAt: invitation.expiresAt?.toISOString() ?? null,
          message: invitation.message,
          sentAt: invitation.lastSentAt.toISOString(),
          createdAt: invitation.createdAt.toISOString(),
          link,
        },
      },
      { status: 201 }
    );
  } catch (error) {
    if (error instanceof Error && error.name === "ZodError") {
      return NextResponse.json(
        { error: "Validation failed", details: error },
        { status: 400 }
      );
    }
    logger.error("Admin invitation create error", {
      error: error instanceof Error ? error.message : "unknown",
    });
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}
