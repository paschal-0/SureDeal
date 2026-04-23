import type { NotificationsResponse } from "../../types/domain";
import type { AuthorizedFetch } from "./escrows";

interface ListNotificationsOptions {
  page?: number;
  limit?: number;
  read?: "read" | "unread" | "all";
}

function buildQuery(options: ListNotificationsOptions) {
  const params = new URLSearchParams();
  if (options.page) params.set("page", String(options.page));
  if (options.limit) params.set("limit", String(options.limit));
  if (options.read && options.read !== "all") params.set("read", options.read);
  const qs = params.toString();
  return qs.length > 0 ? `?${qs}` : "";
}

export async function listNotifications(
  authorizedFetch: AuthorizedFetch,
  options: ListNotificationsOptions = {}
) {
  return authorizedFetch<NotificationsResponse>(
    `/api/notifications${buildQuery(options)}`
  );
}

export async function markNotificationsRead(
  authorizedFetch: AuthorizedFetch,
  ids: string[] = []
) {
  return authorizedFetch<{ message: string; updated: number }>("/api/notifications", {
    method: "PATCH",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(ids.length > 0 ? { ids } : { markAll: true }),
  });
}

