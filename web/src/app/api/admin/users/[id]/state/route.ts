import { AccountState, UserRole } from "@prisma/client";
import { NextRequest, NextResponse } from "next/server";
import { writeAdminAuditLog } from "@/lib/audit-log";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { logger } from "@/lib/logger";
import { getRequestIp } from "@/lib/rate-limit";
import { hasAdminPermission } from "@/lib/rbac";
import { adminUpdateUserStateSchema } from "@/lib/validations";

const SUPER_TIER_ROLES: readonly UserRole[] = [UserRole.SUPER_ADMIN, UserRole.ADMIN];

class UserStateUpdateError extends Error {
  status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = "UserStateUpdateError";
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
    if (!hasAdminPermission(session.user.role, "MANAGE_USER_STATE")) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const { id } = await params;
    const body = await req.json();
    const validated = adminUpdateUserStateSchema.parse({
      ...body,
      userId: id,
    });
    const nextState = validated.accountState as AccountState;

    if (
      session.user.id === id &&
      (nextState === AccountState.SUSPENDED || nextState === AccountState.BANNED)
    ) {
      return NextResponse.json(
        { error: "You cannot suspend or ban your own account." },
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
            accountState: true,
          },
        });

        if (!currentUser) {
          throw new UserStateUpdateError("User not found", 404);
        }

        if (currentUser.accountState === nextState) {
          return {
            existingUser: currentUser,
            updatedUser: currentUser,
            unchanged: true,
          } as const;
        }

        const isDisablingLastSuperTier =
          SUPER_TIER_ROLES.includes(currentUser.role) &&
          nextState !== AccountState.ACTIVE;

        if (isDisablingLastSuperTier) {
          const lockedActiveSuperTierRows = await tx.$queryRaw<Array<{ id: string }>>`
            SELECT "id"
            FROM "users"
            WHERE "role" IN ('SUPER_ADMIN', 'ADMIN')
              AND "accountState" = 'ACTIVE'
            FOR UPDATE
          `;

          if (lockedActiveSuperTierRows.length <= 1) {
            throw new UserStateUpdateError(
              "At least one active super-admin tier account must remain.",
              400
            );
          }
        }

        const nextUser = await tx.user.update({
          where: { id },
          data: { accountState: nextState },
          select: {
            id: true,
            name: true,
            email: true,
            role: true,
            accountState: true,
          },
        });

        if (nextState === AccountState.BANNED || nextState === AccountState.SUSPENDED) {
          await tx.session.deleteMany({
            where: { userId: id },
          });
        }

        return {
          existingUser: currentUser,
          updatedUser: nextUser,
          unchanged: false,
        } as const;
      }
    );

    if (unchanged) {
      return NextResponse.json({
        message: "Account state already set",
        user: existingUser,
      });
    }

    await writeAdminAuditLog({
      actorId: session.user.id,
      action: "admin.user.state.update",
      targetType: "user",
      targetId: id,
      ipAddress: getRequestIp(req.headers),
      userAgent: req.headers.get("user-agent") || undefined,
      metadata: {
        fromState: existingUser.accountState,
        toState: updatedUser.accountState,
        reason: validated.reason,
      },
    });

    return NextResponse.json({
      message: "User account state updated",
      user: updatedUser,
    });
  } catch (error) {
    if (error instanceof Error && error.name === "ZodError") {
      return NextResponse.json(
        { error: "Validation failed", details: error },
        { status: 400 }
      );
    }
    if (error instanceof UserStateUpdateError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    logger.error("Admin user state update error", {
      error: error instanceof Error ? error.message : "unknown",
    });
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}

