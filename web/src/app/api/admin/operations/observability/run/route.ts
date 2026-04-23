import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { writeAdminAuditLog } from "@/lib/audit-log";
import { logger } from "@/lib/logger";
import { runOperationalObservabilitySweep } from "@/lib/observability";
import { consumeRateLimit, getRequestIp } from "@/lib/rate-limit";
import { hasAdminPermission } from "@/lib/rbac";

function isCronAuthorized(req: NextRequest) {
  const configuredKey = process.env.OBSERVABILITY_API_KEY;
  if (!configuredKey) return false;
  const supplied = req.headers.get("x-observability-key");
  return supplied === configuredKey;
}

export async function POST(req: NextRequest) {
  try {
    const cronAuthorized = isCronAuthorized(req);
    const ip = getRequestIp(req.headers);
    let actorId: string | null = null;

    if (!cronAuthorized) {
      const session = await auth();
      if (!session?.user?.id) {
        return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
      }
      if (!hasAdminPermission(session.user.role, "OPERATIONS_RUN")) {
        return NextResponse.json({ error: "Forbidden" }, { status: 403 });
      }
      actorId = session.user.id;
      const rateLimit = await consumeRateLimit({
        key: `ops:observability:admin:${session.user.id}:${ip}`,
        limit: 30,
        windowMs: 15 * 60 * 1000,
      });
      if (!rateLimit.allowed) {
        return NextResponse.json(
          { error: "Too many observability run attempts." },
          { status: 429 }
        );
      }
    }

    const snapshot = await runOperationalObservabilitySweep({
      actorId,
      source: "manual",
    });

    await writeAdminAuditLog({
      actorId,
      action: cronAuthorized
        ? "system.operations.observability.run"
        : "admin.operations.observability.run",
      targetType: "operations",
      targetId: "observability",
      ipAddress: ip,
      userAgent: req.headers.get("user-agent") || undefined,
      metadata: {
        cronAuthorized,
        snapshot,
      },
    });

    return NextResponse.json(
      {
        message: "Observability sweep completed",
        snapshot,
      },
      { status: 200 }
    );
  } catch (error) {
    logger.error("Observability sweep endpoint failed", {
      error: error instanceof Error ? error.message : "unknown",
    });
    return NextResponse.json(
      { error: "Failed to run observability sweep" },
      { status: 500 }
    );
  }
}

