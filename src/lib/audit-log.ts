import { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { logger } from "@/lib/logger";

interface AdminAuditLogInput {
  actorId?: string | null;
  action: string;
  targetType?: string;
  targetId?: string;
  ipAddress?: string;
  userAgent?: string;
  metadata?: Record<string, unknown>;
}

function toPrismaJsonValue(value: unknown): Prisma.InputJsonValue | null {
  if (value === null) return null;

  if (
    typeof value === "string" ||
    typeof value === "number" ||
    typeof value === "boolean"
  ) {
    return value;
  }

  if (typeof value === "bigint") {
    return value.toString();
  }

  if (value instanceof Date) {
    return value.toISOString();
  }

  if (Array.isArray(value)) {
    return value.map((entry) => toPrismaJsonValue(entry)) as Prisma.InputJsonArray;
  }

  if (typeof value === "object") {
    const normalized: Record<string, Prisma.InputJsonValue | null> = {};
    for (const [key, entry] of Object.entries(value as Record<string, unknown>)) {
      if (typeof entry === "undefined") continue;
      normalized[key] = toPrismaJsonValue(entry);
    }
    return normalized as Prisma.InputJsonObject;
  }

  return String(value);
}

export async function writeAdminAuditLog(input: AdminAuditLogInput) {
  try {
    await db.adminAuditLog.create({
      data: {
        actorId: input.actorId ?? null,
        action: input.action,
        targetType: input.targetType,
        targetId: input.targetId,
        ipAddress: input.ipAddress,
        userAgent: input.userAgent,
        metadata: input.metadata
          ? (() => {
              const normalized = toPrismaJsonValue(input.metadata);
              return normalized === null ? Prisma.JsonNull : normalized;
            })()
          : undefined,
      },
    });
  } catch (error) {
    logger.warn("Failed to write admin audit log", {
      action: input.action,
      error: error instanceof Error ? error.message : "unknown",
    });
  }
}

