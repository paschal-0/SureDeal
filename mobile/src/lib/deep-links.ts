import type * as Notifications from "expo-notifications";
import { API_BASE_URL } from "../config/env";

export type DeepLinkTarget =
  | { type: "dashboard" }
  | { type: "notifications" }
  | { type: "escrow"; escrowId: string }
  | { type: "dispute"; disputeId: string };

function normalizePathname(url: URL) {
  if (url.protocol === "suredeal:") {
    return `/${url.host}${url.pathname}`.replace(/\/{2,}/g, "/");
  }
  return url.pathname;
}

export function parseDeepLinkTarget(rawUrl: string): DeepLinkTarget | null {
  const trimmed = rawUrl.trim();
  if (!trimmed) return null;

  let parsedUrl: URL;
  try {
    parsedUrl = new URL(trimmed, API_BASE_URL);
  } catch {
    return null;
  }

  const normalizedPath = normalizePathname(parsedUrl).replace(/\/+$/, "");

  if (normalizedPath === "/dashboard") {
    return { type: "dashboard" };
  }

  if (normalizedPath === "/notifications" || normalizedPath === "/dashboard/notifications") {
    return { type: "notifications" };
  }

  const escrowMatch = normalizedPath.match(/^\/dashboard\/escrows\/([^/]+)$/i);
  if (escrowMatch) {
    return { type: "escrow", escrowId: decodeURIComponent(escrowMatch[1]) };
  }

  const disputeMatch = normalizedPath.match(/^\/dashboard\/disputes\/([^/]+)$/i);
  if (disputeMatch) {
    return { type: "dispute", disputeId: decodeURIComponent(disputeMatch[1]) };
  }

  return null;
}

export function readNotificationLink(
  response: Notifications.NotificationResponse
): string | null {
  const data = response.notification.request.content.data as
    | Record<string, unknown>
    | undefined;
  if (!data) return null;

  const candidates = [data.link, data.url, data.deepLink];
  for (const value of candidates) {
    if (typeof value === "string" && value.trim().length > 0) {
      return value.trim();
    }
  }

  return null;
}

