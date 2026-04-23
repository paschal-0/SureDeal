import { UserRole } from "@prisma/client";
import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { writeAdminAuditLog } from "@/lib/audit-log";
import { db } from "@/lib/db";
import { logger } from "@/lib/logger";
import { getRequestIp } from "@/lib/rate-limit";
import { hasAdminPermission } from "@/lib/rbac";
import { adminUpdateUserRoleSchema } from "@/lib/validations";

const SUPER_TIER_ROLES: readonly UserRole[] = [UserRole.SUPER_ADMIN, UserRole.ADMIN];

class RoleUpdateError extends Error {
  status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = "RoleUpdateError";
    this.status = status;
  }
}

export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const session = await auth();
    if (!session?.user?.id) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    if (!hasAdminPermission(session.user.role, "MANAGE_USER_ROLES")) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const { id } = await params;
    const body = await req.json();
    const validated = adminUpdateUserRoleSchema.parse({
      ...body,
      userId: id,
    });
    const nextRole = validated.role as UserRole;

    if (session.user.id === id && session.user.role !== nextRole) {
      return NextResponse.json(
        { error: "You cannot change your own role." },
        { status: 400 }
      );
    }

    const { existingUser, updatedUser, unchanged } = await db.$transaction(
      async (tx) => {
        const currentUser = await tx.user.findUnique({
          where: { id },
          select: {
            id: true,
            name: true,
            email: true,
            role: true,
          },
        });

        if (!currentUser) {
          throw new RoleUpdateError("User not found", 404);
        }

        if (currentUser.role === nextRole) {
          return {
            existingUser: currentUser,
            updatedUser: currentUser,
            unchanged: true,
          } as const;
        }

        const isDemotingLastSuperTier =
          SUPER_TIER_ROLES.includes(currentUser.role) &&
          !SUPER_TIER_ROLES.includes(nextRole);

        if (isDemotingLastSuperTier) {
          // Lock all super-tier users to prevent concurrent "last admin" demotions.
          const lockedSuperTierRows = await tx.$queryRaw<Array<{ id: string }>>`
            SELECT "id"
            FROM "users"
            WHERE "role" IN ('SUPER_ADMIN', 'ADMIN')
            FOR UPDATE
          `;

          if (lockedSuperTierRows.length <= 1) {
            throw new RoleUpdateError(
              "At least one super-admin tier account must remain.",
              400
            );
          }
        }

        const nextUser = await tx.user.update({
          where: { id },
          data: { role: nextRole },
          select: {
            id: true,
            name: true,
            email: true,
            role: true,
          },
        });

        return {
          existingUser: currentUser,
          updatedUser: nextUser,
          unchanged: false,
        } as const;
      }
    );

    if (unchanged) {
      return NextResponse.json({
        message: "Role already set",
        user: existingUser,
      });
    }

    await writeAdminAuditLog({
      actorId: session.user.id,
      action: "admin.user.role.update",
      targetType: "user",
      targetId: id,
      ipAddress: getRequestIp(req.headers),
      userAgent: req.headers.get("user-agent") || undefined,
      metadata: {
        fromRole: existingUser.role,
        toRole: updatedUser.role,
        notes: validated.notes,
      },
    });

    return NextResponse.json({
      message: "User role updated",
      user: updatedUser,
    });
  } catch (error) {
    if (error instanceof Error && error.name === "ZodError") {
      return NextResponse.json(
        { error: "Validation failed", details: error },
        { status: 400 }
      );
    }

    if (error instanceof RoleUpdateError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }

    logger.error("Admin role update error", {
      error: error instanceof Error ? error.message : "unknown",
    });
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}
