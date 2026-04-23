import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { logger } from "@/lib/logger";
import { consumeRateLimit, getRequestIp } from "@/lib/rate-limit";
import { runFinancialReconciliation } from "@/lib/reconciliation";
import { runOperationalObservabilitySweep } from "@/lib/observability";
import { sendOpsAlert } from "@/lib/ops-alert";
import { writeAdminAuditLog } from "@/lib/audit-log";
import { hasAdminPermission } from "@/lib/rbac";

function isCronAuthorized(req: NextRequest) {
  const configuredKey = process.env.RECONCILIATION_API_KEY;
  if (!configuredKey) return false;

  const supplied = req.headers.get("x-reconciliation-key");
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
        key: `ops:reconciliation:admin:${session.user.id}:${ip}`,
        limit: 20,
        windowMs: 15 * 60 * 1000,
      });
      if (!rateLimit.allowed) {
        return NextResponse.json(
          { error: "Too many reconciliation run attempts. Please try again later." },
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
        key: `ops:reconciliation:cron:${ip}`,
        limit: 120,
        windowMs: 60 * 60 * 1000,
      });
      if (!cronRateLimit.allowed) {
        return NextResponse.json(
          { error: "Too many cron reconciliation attempts." },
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
      typeof body?.limit === "number" ? body.limit : Number.parseInt(String(body?.limit || "50"), 10);
    const limit = Number.isFinite(rawLimit)
      ? Math.min(Math.max(rawLimit, 1), 200)
      : 50;
    const rawProviderBalance =
      typeof body?.providerAvailableBalanceKobo === "number" ||
      typeof body?.providerAvailableBalanceKobo === "string"
        ? String(body.providerAvailableBalanceKobo)
        : process.env.RECON_PROVIDER_AVAILABLE_BALANCE_KOBO;
    const rawFreezeThreshold =
      typeof body?.freezeThresholdKobo === "number" ||
      typeof body?.freezeThresholdKobo === "string"
        ? String(body.freezeThresholdKobo)
        : process.env.RECONCILIATION_FREEZE_THRESHOLD_KOBO;
    const rawBankBalance =
      typeof body?.bankAvailableBalanceKobo === "number" ||
      typeof body?.bankAvailableBalanceKobo === "string"
        ? String(body.bankAvailableBalanceKobo)
        : process.env.RECON_BANK_AVAILABLE_BALANCE_KOBO;

    const summary = await runFinancialReconciliation({
      limit,
      providerAvailableBalanceKobo: rawProviderBalance,
      bankAvailableBalanceKobo: rawBankBalance,
      freezeThresholdKobo: rawFreezeThreshold,
    });
    const observability = await runOperationalObservabilitySweep({
      actorId,
      source: "reconciliation",
    });

    await writeAdminAuditLog({
      actorId,
      action: cronAuthorized
        ? "system.reconciliation.run"
        : "admin.reconciliation.run",
      targetType: "reconciliation",
      targetId: "manual_or_cron",
      ipAddress: ip,
      userAgent: req.headers.get("user-agent") || undefined,
      metadata: {
        limit,
        providerAvailableBalanceKobo: rawProviderBalance || null,
        bankAvailableBalanceKobo: rawBankBalance || null,
        freezeThresholdKobo: rawFreezeThreshold || null,
        cronAuthorized,
        observability,
        summary,
      },
    });

    return NextResponse.json(
      {
        message: "Reconciliation completed",
        summary,
        observability,
      },
      { status: 200 }
    );
  } catch (error) {
    logger.error("Reconciliation run failed", {
      error: error instanceof Error ? error.message : "unknown",
    });
    await sendOpsAlert({
      event: "reconciliation.run.failed",
      severity: "critical",
      message: "Reconciliation run endpoint failed.",
      context: {
        error: error instanceof Error ? error.message : "unknown",
      },
    });
    return NextResponse.json(
      { error: "Failed to run reconciliation" },
      { status: 500 }
    );
  }
}

