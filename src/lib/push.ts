import webpush from "web-push";
import { logger } from "./logger";

export interface PushSubscriptionRecord {
  endpoint: string;
  p256dh: string;
  auth: string;
}

export interface PushNotificationPayload {
  title: string;
  message: string;
  link?: string;
  type: string;
  metadata?: Record<string, unknown>;
}

let vapidConfigured = false;

function getVapidConfig() {
  const subject = process.env.VAPID_SUBJECT;
  const publicKey = process.env.VAPID_PUBLIC_KEY;
  const privateKey = process.env.VAPID_PRIVATE_KEY;
  return { subject, publicKey, privateKey };
}

function ensureVapidConfigured() {
  if (vapidConfigured) return true;
  const config = getVapidConfig();
  if (!config.subject || !config.publicKey || !config.privateKey) {
    return false;
  }
  webpush.setVapidDetails(config.subject, config.publicKey, config.privateKey);
  vapidConfigured = true;
  return true;
}

export function isWebPushConfigured() {
  const config = getVapidConfig();
  return Boolean(config.subject && config.publicKey && config.privateKey);
}

export async function sendWebPushNotification(params: {
  subscription: PushSubscriptionRecord;
  payload: PushNotificationPayload;
}) {
  if (!ensureVapidConfigured()) {
    return { delivered: false, stale: false, skipped: true };
  }

  try {
    await webpush.sendNotification(
      {
        endpoint: params.subscription.endpoint,
        keys: {
          p256dh: params.subscription.p256dh,
          auth: params.subscription.auth,
        },
      },
      JSON.stringify({
        title: params.payload.title,
        body: params.payload.message,
        link: params.payload.link,
        type: params.payload.type,
        metadata: params.payload.metadata || {},
      }),
      {
        TTL: 300,
      }
    );
    return { delivered: true, stale: false, skipped: false };
  } catch (error) {
    const statusCode =
      typeof error === "object" &&
      error &&
      "statusCode" in error &&
      typeof (error as { statusCode?: unknown }).statusCode === "number"
        ? ((error as { statusCode: number }).statusCode as number)
        : undefined;
    const stale = statusCode === 404 || statusCode === 410;
    logger.warn("Web push dispatch failed", {
      endpoint: params.subscription.endpoint,
      statusCode,
      stale,
      error: error instanceof Error ? error.message : "unknown",
    });
    return { delivered: false, stale, skipped: false };
  }
}

