import { logger } from "@/lib/logger";

export type OpsAlertSeverity = "info" | "warning" | "critical";

interface SendOpsAlertInput {
  event: string;
  message: string;
  severity?: OpsAlertSeverity;
  context?: Record<string, unknown>;
}

export async function sendOpsAlert(input: SendOpsAlertInput) {
  const webhookUrl = process.env.OPS_ALERT_WEBHOOK_URL;
  if (!webhookUrl) {
    return;
  }

  const payload = {
    event: input.event,
    message: input.message,
    severity: input.severity ?? "warning",
    context: input.context ?? {},
    timestamp: new Date().toISOString(),
    service: process.env.NEXT_PUBLIC_APP_NAME || "SureDeal",
    environment: process.env.NODE_ENV || "development",
  };

  try {
    const response = await fetch(webhookUrl, {
      method: "POST",
      headers: {
        "content-type": "application/json",
      },
      body: JSON.stringify(payload),
      cache: "no-store",
    });

    if (!response.ok) {
      logger.warn("Ops alert webhook returned non-2xx", {
        status: response.status,
        event: input.event,
      });
    }
  } catch (error) {
    logger.warn("Ops alert webhook call failed", {
      event: input.event,
      error: error instanceof Error ? error.message : "unknown",
    });
  }
}
