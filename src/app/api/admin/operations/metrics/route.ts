import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { writeAdminAuditLog } from "@/lib/audit-log";
import { buildOperationsMetricsSnapshot } from "@/lib/operations-metrics";
import { consumeRateLimit, getRequestIp } from "@/lib/rate-limit";
import { hasAdminPermission } from "@/lib/rbac";

export async function GET(req: NextRequest) {
  const session = await auth();
  if (!session?.user?.id) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!hasAdminPermission(session.user.role, "OPERATIONS_RUN")) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const ip = getRequestIp(req.headers);
  const rateLimit = await consumeRateLimit({
    key: `admin:operations:metrics:${session.user.id}:${ip}`,
    limit: 120,
    windowMs: 15 * 60 * 1000,
  });
  if (!rateLimit.allowed) {
    return NextResponse.json(
      { error: "Too many metrics requests. Please try again later." },
      { status: 429 }
    );
  }

  const snapshot = await buildOperationsMetricsSnapshot();
  await writeAdminAuditLog({
    actorId: session.user.id,
    action: "admin.operations.metrics.read",
    targetType: "operations",
    targetId: "snapshot",
    ipAddress: ip,
    userAgent: req.headers.get("user-agent") || undefined,
  });

  return NextResponse.json({
    message: "Operations metrics snapshot generated",
    snapshot,
  });
}
