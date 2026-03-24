"use client";

import { useState } from "react";
import Link from "next/link";
import { Bell, CheckCheck, Loader2 } from "lucide-react";

interface NotificationItem {
  id: string;
  title: string;
  message: string;
  read: boolean;
  link: string | null;
  createdAt: string;
}

interface NotificationsListClientProps {
  initialNotifications: NotificationItem[];
  initialUnreadCount: number;
}

export function NotificationsListClient({
  initialNotifications,
  initialUnreadCount,
}: NotificationsListClientProps) {
  const [notifications, setNotifications] = useState(initialNotifications);
  const [unreadCount, setUnreadCount] = useState(initialUnreadCount);
  const [loading, setLoading] = useState<string | null>(null);
  const [error, setError] = useState("");

  const markAsRead = async (ids?: string[]) => {
    const actionKey = ids ? ids.join(",") : "all";
    setLoading(actionKey);
    setError("");

    try {
      const response = await fetch("/api/notifications", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(ids ? { ids } : { markAll: true }),
      });
      const data = await response.json();

      if (!response.ok) {
        setError(data.error || "Failed to update notifications");
        setLoading(null);
        return;
      }

      if (ids && ids.length > 0) {
        setNotifications((prev) =>
          prev.map((notification) =>
            ids.includes(notification.id)
              ? { ...notification, read: true }
              : notification
          )
        );
        setUnreadCount((prev) => Math.max(0, prev - ids.length));
      } else {
        setNotifications((prev) =>
          prev.map((notification) => ({ ...notification, read: true }))
        );
        setUnreadCount(0);
      }
    } catch {
      setError("Failed to update notifications");
    } finally {
      setLoading(null);
    }
  };

  if (notifications.length === 0) {
    return (
      <div className="glass-card p-12 text-center">
        <Bell className="w-12 h-12 text-sd-text-muted/40 mx-auto mb-4" />
        <p className="text-lg font-semibold mb-2">No notifications yet</p>
        <p className="text-sd-text-muted text-sm">
          Transaction and dispute updates will appear here.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="glass-card p-4 flex items-center justify-between gap-3">
        <p className="text-sm text-sd-text-muted">
          {unreadCount} unread notification{unreadCount === 1 ? "" : "s"}
        </p>
        <button
          onClick={() => markAsRead()}
          disabled={loading === "all" || unreadCount === 0}
          className="btn-secondary !py-2 !px-3 text-xs justify-center"
        >
          {loading === "all" ? (
            <Loader2 className="w-4 h-4 animate-spin" />
          ) : (
            <>
              <CheckCheck className="w-4 h-4" /> Mark all read
            </>
          )}
        </button>
      </div>

      {error && (
        <div className="p-3 rounded-lg bg-sd-danger/10 border border-sd-danger/20 text-sd-danger text-sm">
          {error}
        </div>
      )}

      <div className="glass-card overflow-hidden divide-y divide-sd-border">
        {notifications.map((notification) => {
          const itemLoading = loading === notification.id;
          return (
            <div key={notification.id} className="p-4 sm:p-5">
              <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2">
                    <p className="font-semibold text-sm">{notification.title}</p>
                    {!notification.read && (
                      <span className="text-[10px] px-2 py-0.5 rounded-full bg-blue-500/20 text-blue-300">
                        New
                      </span>
                    )}
                  </div>
                  <p className="text-sm text-sd-text-muted mt-1">{notification.message}</p>
                  <p className="text-xs text-sd-text-muted mt-2">
                    {new Intl.DateTimeFormat("en-NG", {
                      dateStyle: "medium",
                      timeStyle: "short",
                    }).format(new Date(notification.createdAt))}
                  </p>
                </div>

                <div className="flex items-center gap-2">
                  {notification.link && (
                    <Link
                      href={notification.link}
                      className="text-sd-primary-light text-xs hover:underline"
                    >
                      Open
                    </Link>
                  )}
                  {!notification.read && (
                    <button
                      onClick={() => markAsRead([notification.id])}
                      disabled={itemLoading}
                      className="btn-secondary !py-1.5 !px-2.5 text-xs justify-center"
                    >
                      {itemLoading ? (
                        <Loader2 className="w-3 h-3 animate-spin" />
                      ) : (
                        "Mark read"
                      )}
                    </button>
                  )}
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
