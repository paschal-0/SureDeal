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

const EXPO_ENDPOINT_PREFIX = "https://expo.push/token/";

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

export function toExpoEndpoint(expoPushToken: string) {
  return `${EXPO_ENDPOINT_PREFIX}${encodeURIComponent(expoPushToken.trim())}`;
}

export function getExpoPushTokenFromEndpoint(endpoint: string) {
  if (!endpoint.startsWith(EXPO_ENDPOINT_PREFIX)) {
    return null;
  }

  const encoded = endpoint.slice(EXPO_ENDPOINT_PREFIX.length).trim();
  if (!encoded) return null;

  try {
    return decodeURIComponent(encoded);
  } catch {
    return null;
  }
}

export function isExpoEndpoint(endpoint: string) {
  return endpoint.startsWith(EXPO_ENDPOINT_PREFIX);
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

function getExpoAuthHeaders() {
  const token = process.env.EXPO_PUSH_ACCESS_TOKEN?.trim();
  if (!token) return {};
  return { authorization: `Bearer ${token}` };
}

export async function sendExpoPushNotification(params: {
  expoPushToken: string;
  payload: PushNotificationPayload;
}) {
  try {
    const response = await fetch("https://exp.host/--/api/v2/push/send", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        accept: "application/json",
        ...getExpoAuthHeaders(),
      },
      body: JSON.stringify({
        to: params.expoPushToken,
        title: params.payload.title,
        body: params.payload.message,
        data: {
          link: params.payload.link,
          type: params.payload.type,
          ...(params.payload.metadata ?? {}),
        },
      }),
      cache: "no-store",
    });

    const payload = (await response.json().catch(() => null)) as
      | {
          data?:
            | {
                status?: "ok" | "error";
                message?: string;
                details?: { error?: string };
              }
            | Array<{
                status?: "ok" | "error";
                message?: string;
                details?: { error?: string };
              }>;
          errors?: Array<{ message?: string }>;
        }
      | null;

    if (!response.ok) {
      logger.warn("Expo push dispatch failed", {
        token: params.expoPushToken,
        statusCode: response.status,
        error:
          payload?.errors?.[0]?.message ||
          "non-2xx response from Expo push API",
      });
      return { delivered: false, stale: false, skipped: false };
    }

    const firstResult = Array.isArray(payload?.data)
      ? payload?.data[0]
      : payload?.data;
    const stale = firstResult?.details?.error === "DeviceNotRegistered";

    if (firstResult?.status !== "ok") {
      logger.warn("Expo push returned non-ok status", {
        token: params.expoPushToken,
        status: firstResult?.status,
        error: firstResult?.details?.error || firstResult?.message || "unknown",
      });
      return { delivered: false, stale, skipped: false };
    }

    return { delivered: true, stale: false, skipped: false };
  } catch (error) {
    logger.warn("Expo push dispatch exception", {
      token: params.expoPushToken,
      error: error instanceof Error ? error.message : "unknown",
    });
    return { delivered: false, stale: false, skipped: false };
  }
}
