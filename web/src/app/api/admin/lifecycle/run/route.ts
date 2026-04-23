import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { runEscrowLifecycleAutomation } from "@/lib/lifecycle";
import { logger } from "@/lib/logger";
import { runOperationalObservabilitySweep } from "@/lib/observability";
import { sendOpsAlert } from "@/lib/ops-alert";
import { consumeRateLimit, getRequestIp } from "@/lib/rate-limit";
import { runDailyFinancialReconciliation } from "@/lib/reconciliation";
import { writeAdminAuditLog } from "@/lib/audit-log";
import { hasAdminPermission } from "@/lib/rbac";

function isCronAuthorized(req: NextRequest) {
  const configuredKey = process.env.LIFECYCLE_API_KEY;
  if (!configuredKey) return false;

  const supplied = req.headers.get("x-lifecycle-key");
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
        key: `ops:lifecycle:admin:${session.user.id}:${ip}`,
        limit: 20,
        windowMs: 15 * 60 * 1000,
      });
      if (!rateLimit.allowed) {
        return NextResponse.json(
          { error: "Too many lifecycle run attempts. Please try again later." },
          {
            status: 429,
            headers: {
              "retry-after": Math.ceil(rateLimit.retryAfterMs / 1000).toString(),
            },
          }
        );
      }
    } else {
      const cronRateLimit = await consumeRateLimit({
        key: `ops:lifecycle:cron:${ip}`,
        limit: 120,
        windowMs: 60 * 60 * 1000,
      });
      if (!cronRateLimit.allowed) {
        return NextResponse.json(
          { error: "Too many cron lifecycle attempts." },
          {
            status: 429,
            headers: {
              "retry-after": Math.ceil(cronRateLimit.retryAfterMs / 1000).toString(),
            },
          }
        );
      }
    }

    const body = await req.json().catch(() => ({}));
    const rawLimit =
      typeof body?.limit === "number"
        ? body.limit
        : Number.parseInt(String(body?.limit || "50"), 10);
    const limit = Number.isFinite(rawLimit)
      ? Math.min(Math.max(rawLimit, 1), 200)
      : 50;
    const rawEscalationDays =
      typeof body?.disputeEscalationDays === "number"
        ? body.disputeEscalationDays
        : Number.parseInt(String(body?.disputeEscalationDays || ""), 10);
    const disputeEscalationDays = Number.isFinite(rawEscalationDays)
      ? Math.min(Math.max(rawEscalationDays, 1), 30)
      : undefined;
    const runDailyReconciliation =
      typeof body?.runDailyReconciliation === "boolean"
        ? body.runDailyReconciliation
        : cronAuthorized;

    const summary = await runEscrowLifecycleAutomation(
      typeof disputeEscalationDays === "number"
        ? { limit, disputeEscalationDays }
        : { limit }
    );
    const reconciliation =
      runDailyReconciliation
        ? await runDailyFinancialReconciliation({
            limit: Math.max(limit, 100),
          })
        : null;
    const observability = await runOperationalObservabilitySweep({
      actorId,
      source: "lifecycle",
    });

    await writeAdminAuditLog({
      actorId,
      action: cronAuthorized ? "system.lifecycle.run" : "admin.lifecycle.run",
      targetType: "lifecycle",
      targetId: "manual_or_cron",
      ipAddress: ip,
      userAgent: req.headers.get("user-agent") || undefined,
      metadata: {
        limit,
        disputeEscalationDays,
        cronAuthorized,
        runDailyReconciliation,
        reconciliation,
        observability,
        summary,
      },
    });

    return NextResponse.json(
      {
        message: "Lifecycle automation run completed",
        summary,
        reconciliation,
        observability,
      },
      { status: 200 }
    );
  } catch (error) {
    logger.error("Lifecycle automation run failed", {
      error: error instanceof Error ? error.message : "unknown",
    });
    await sendOpsAlert({
      event: "lifecycle.run.failed",
      severity: "critical",
      message: "Lifecycle automation endpoint failed.",
      context: {
        error: error instanceof Error ? error.message : "unknown",
      },
    });
    return NextResponse.json(
      { error: "Failed to run lifecycle automation" },
      { status: 500 }
    );
  }
}

