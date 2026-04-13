import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { logger } from "@/lib/logger";
import { processPendingVisionAnalyses } from "@/lib/vision";
import { consumeRateLimit, getRequestIp } from "@/lib/rate-limit";
import { writeAdminAuditLog } from "@/lib/audit-log";
import { hasAdminPermission } from "@/lib/rbac";

function isCronAuthorized(req: NextRequest) {
  const configuredKey = process.env.DISPUTE_VISION_API_KEY;
  if (!configuredKey) return false;
  const supplied = req.headers.get("x-dispute-vision-key");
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
      if (!hasAdminPermission(session.user.role, "DISPUTE_MANAGE")) {
        return NextResponse.json({ error: "Forbidden" }, { status: 403 });
      }
      actorId = session.user.id;

      const rateLimit = await consumeRateLimit({
        key: `admin:disputes:vision:run:${session.user.id}:${ip}`,
        limit: 40,
        windowMs: 15 * 60 * 1000,
      });
      if (!rateLimit.allowed) {
        return NextResponse.json(
          { error: "Too many dispute vision runs. Please try again later." },
          {
            status: 429,
            headers: {
              "retry-after": Math.ceil(rateLimit.retryAfterMs / 1000).toString(),
            },
          }
        );
      }
    }

    const body = await req.json().catch(() => ({}));
    const rawLimit =
      typeof body?.limit === "number" ? body.limit : Number.parseInt(String(body?.limit || "40"), 10);
    const limit = Number.isFinite(rawLimit) ? Math.min(Math.max(rawLimit, 1), 200) : 40;
    const disputeId =
      typeof body?.disputeId === "string" && body.disputeId.trim().length > 0
        ? body.disputeId.trim()
        : undefined;

    const summary = await processPendingVisionAnalyses({ limit, disputeId });

    await writeAdminAuditLog({
      actorId,
      action: cronAuthorized ? "system.dispute.vision.run" : "admin.dispute.vision.run",
      targetType: "dispute_vision",
      targetId: disputeId || "all",
      ipAddress: ip,
      userAgent: req.headers.get("user-agent") || undefined,
      metadata: {
        cronAuthorized,
        limit,
        disputeId: disputeId || null,
        summary,
      },
    });

    return NextResponse.json({
      message: "Dispute vision processing completed",
      summary,
    });
  } catch (error) {
    logger.error("Dispute vision processing endpoint failed", {
      error: error instanceof Error ? error.message : "unknown",
    });
    return NextResponse.json(
      { error: "Failed to process dispute vision analyses" },
      { status: 500 }
    );
  }
}
