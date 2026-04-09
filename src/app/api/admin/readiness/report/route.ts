import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { writeAdminAuditLog } from "@/lib/audit-log";
import { buildLaunchReadinessReport } from "@/lib/readiness";
import { consumeRateLimit, getRequestIp } from "@/lib/rate-limit";
import { hasAdminPermission } from "@/lib/rbac";

function isReadinessKeyAuthorized(req: NextRequest) {
  const configuredKey = process.env.READINESS_API_KEY;
  if (!configuredKey) return false;
  const supplied = req.headers.get("x-readiness-key");
  return supplied === configuredKey;
}

export async function GET(req: NextRequest) {
  try {
    const keyAuthorized = isReadinessKeyAuthorized(req);
    const ip = getRequestIp(req.headers);
    let actorId: string | null = null;

    if (!keyAuthorized) {
      const session = await auth();
      if (!session?.user?.id) {
        return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
      }

      if (!hasAdminPermission(session.user.role, "OPERATIONS_RUN")) {
        return NextResponse.json({ error: "Forbidden" }, { status: 403 });
      }

      actorId = session.user.id;

      const rateLimit = await consumeRateLimit({
        key: `ops:readiness:admin:${session.user.id}:${ip}`,
        limit: 60,
        windowMs: 15 * 60 * 1000,
      });
      if (!rateLimit.allowed) {
        return NextResponse.json(
          { error: "Too many readiness report requests. Please try again later." },
          {
            status: 429,
            headers: {
              "retry-after": Math.ceil(rateLimit.retryAfterMs / 1000).toString(),
            },
          }
        );
      }
    }

    const { searchParams } = new URL(req.url);
    const rawLookbackDays = Number.parseInt(searchParams.get("lookbackDays") || "30", 10);
    const lookbackDays = Number.isFinite(rawLookbackDays)
      ? Math.min(Math.max(rawLookbackDays, 7), 180)
      : 30;

    const report = await buildLaunchReadinessReport({ lookbackDays });

    await writeAdminAuditLog({
      actorId,
      action: keyAuthorized
        ? "system.readiness.report"
        : "admin.readiness.report",
      targetType: "readiness",
      targetId: "launch_go_no_go",
      ipAddress: ip,
      userAgent: req.headers.get("user-agent") || undefined,
      metadata: {
        lookbackDays,
        decision: report.decision,
        summary: report.summary,
        keyAuthorized,
      },
    });

    return NextResponse.json({
      message: "Launch readiness report generated",
      report,
    });
  } catch (error) {
    return NextResponse.json(
      {
        error: error instanceof Error ? error.message : "Internal server error",
      },
      { status: 500 }
    );
  }
}
