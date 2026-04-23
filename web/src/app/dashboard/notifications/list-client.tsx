"use client";

import { useState } from "react";
import Link from "next/link";
import {
  Bell,
  CheckCheck,
  ChevronDown,
  Gavel,
  Handshake,
  Loader2,
  Lock,
  ShieldCheck,
  Wallet,
} from "lucide-react";
import { NotificationType } from "@prisma/client";

interface NotificationItem {
  id: string;
  type: NotificationType;
  title: string;
  message: string;
  read: boolean;
  link: string | null;
  createdAt: string;
}

interface NotificationsListClientProps {
  initialNotifications: NotificationItem[];
  initialUnreadCount: number;
  currentFilter: "all" | "unread" | "transactional" | "account";
  filterLinks: Array<{
    label: string;
    href: string;
    active: boolean;
  }>;
  nextPageHref: string | null;
  searchQuery: string;
  total: number;
}

export function NotificationsListClient({
  initialNotifications,
  initialUnreadCount,
  currentFilter,
  filterLinks,
  nextPageHref,
  searchQuery,
  total,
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
            ids.includes(notification.id) ? { ...notification, read: true } : notification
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
      <div className="rounded-3xl bg-white dark:bg-[#111A42] p-8 text-center sm:p-12">
        <Bell className="mx-auto mb-4 h-12 w-12 text-[#747963] dark:text-[#8B97B5]/40" />
        <p className="mb-2 text-lg font-semibold">No notifications yet</p>
        <p className="text-sm text-[#747963] dark:text-[#8B97B5]">
          Transaction and dispute updates will appear here.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-10">
      <div className="mb-10 flex flex-col gap-4 md:mb-12 md:flex-row md:items-end md:justify-between">
        <div>
          <h1 className="font-headline text-3xl font-extrabold tracking-tight text-[#191C18] dark:text-[#EFF2EB] sm:text-4xl md:text-5xl lg:text-6xl">
            Notification Center
          </h1>
          <p className="mt-2 text-base font-medium text-[#444935] dark:text-[#9EA8CC] sm:text-lg">
            Keep track of your escrow activity and account security.
          </p>
        </div>
        <button
          onClick={() => markAsRead()}
          disabled={loading === "all" || unreadCount === 0}
          className="inline-flex items-center gap-2 self-start font-bold text-[#006C52] transition-opacity hover:opacity-80 disabled:cursor-not-allowed disabled:opacity-40"
        >
          {loading === "all" ? <Loader2 className="h-4 w-4 animate-spin" /> : <CheckCheck className="h-4 w-4" />}
          <span>Mark all as read</span>
        </button>
      </div>

      <div className="flex flex-wrap gap-3">
        {filterLinks.map((filter) => (
          <Link
            key={filter.label}
            href={filter.href}
            className={`rounded-full px-6 py-2.5 text-sm font-bold transition-all ${
              filter.active
                ? "bg-[#C8F542] text-[#566E00]"
                : "bg-[#F2F4ED] dark:bg-[#0B1227] text-[#444935] dark:text-[#9EA8CC] hover:bg-[#E7E9E2] dark:bg-[#171F3D]"
            }`}
          >
            {filter.label}
          </Link>
        ))}
      </div>

      {searchQuery ? (
        <p className="text-sm text-[#747963] dark:text-[#8B97B5]">
          Search: <span className="font-semibold text-[#191C18] dark:text-[#EFF2EB]">{searchQuery}</span> ({total} results)
        </p>
      ) : null}

      {error ? (
        <div className="rounded-xl border border-[#BA1A1A]/20 bg-[#FFDAD6] p-3 text-sm text-[#93000A]">
          {error}
        </div>
      ) : null}

      <div className="space-y-4">
        {notifications.map((notification) => {
          const itemLoading = loading === notification.id;
          const visuals = getNotificationVisuals(notification);
          const timeText = formatTimeLabel(notification.createdAt);
          const showUnreadDot = !notification.read;
          const actionLabel = getActionLabel(notification.type);
          const actionHref = notification.link || fallbackHrefForType(notification.type);
          const markReadAndNavigate = () => {
            if (!notification.read) {
              void markAsRead([notification.id]);
            }
          };

          return (
            <div
              key={notification.id}
            className={`group relative flex items-start gap-4 rounded-3xl p-4 transition-all sm:gap-6 sm:p-6 ${
                visuals.cardClass
              }`}
            >
              {showUnreadDot ? (
                <div className="absolute right-6 top-6">
                  <span className={`block h-2.5 w-2.5 rounded-full ${visuals.dotClass}`} />
                </div>
              ) : null}

              <div
                className={`flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl ${visuals.iconContainerClass}`}
              >
                {visuals.icon}
              </div>

              <div className={`flex-1 ${notification.read && !visuals.critical ? "opacity-70" : ""}`}>
                <div className="mb-1 flex items-start justify-between gap-3">
                  <h3
                    className={`font-headline text-lg font-semibold leading-tight sm:text-xl md:text-2xl ${visuals.titleClass}`}
                  >
                    {notification.title}
                  </h3>
                  <span className={`font-mono text-xs font-medium ${visuals.timeClass}`}>{timeText}</span>
                </div>

                <p className={`mb-3 max-w-2xl text-sm leading-relaxed sm:text-base ${visuals.messageClass}`}>
                  {notification.message}
                </p>

                <div className="flex items-center gap-3">
                  <span className={`rounded-full px-3 py-1 font-mono text-[10px] font-bold uppercase tracking-wider ${visuals.tagClass}`}>
                    {visuals.tagLabel}
                  </span>

                  {actionHref && actionLabel ? (
                    <Link
                      href={actionHref}
                      onClick={markReadAndNavigate}
                      className={`text-sm font-bold transition-opacity hover:opacity-70 ${visuals.actionClass}`}
                    >
                      {itemLoading ? (
                        <span className="inline-flex items-center gap-1">
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          Opening...
                        </span>
                      ) : (
                        actionLabel
                      )}
                    </Link>
                  ) : !notification.read ? (
                    <button
                      type="button"
                      onClick={() => markAsRead([notification.id])}
                      disabled={itemLoading}
                      className="text-sm font-bold text-[#006C52] transition-opacity hover:opacity-70 disabled:opacity-50"
                    >
                      {itemLoading ? "Marking..." : "Mark as read"}
                    </button>
                  ) : null}
                </div>
              </div>
            </div>
          );
        })}
      </div>

      <div className="mt-12 flex justify-center">
        {nextPageHref ? (
          <Link
            href={nextPageHref}
            className="inline-flex items-center gap-2 rounded-full bg-[#F2F4ED] dark:bg-[#0B1227] px-8 py-3 font-bold text-[#191C18] dark:text-[#EFF2EB] transition-colors hover:bg-[#E7E9E2] dark:bg-[#171F3D]"
          >
            <span>Load older notifications</span>
            <ChevronDown className="h-4 w-4" />
          </Link>
        ) : (
          <button
            type="button"
            disabled
            className="inline-flex items-center gap-2 rounded-full bg-[#F2F4ED] dark:bg-[#0B1227] px-8 py-3 font-bold text-[#747963] dark:text-[#8B97B5] opacity-70"
          >
            <span>{currentFilter === "unread" ? "No unread notifications left" : "No older notifications"}</span>
            <ChevronDown className="h-4 w-4" />
          </button>
        )}
      </div>
    </div>
  );
}

function formatTimeLabel(value: string) {
  const createdAt = new Date(value);
  const now = new Date();

  const isSameDay =
    createdAt.getFullYear() === now.getFullYear() &&
    createdAt.getMonth() === now.getMonth() &&
    createdAt.getDate() === now.getDate();

  if (isSameDay) {
    return new Intl.DateTimeFormat("en-US", {
      hour: "2-digit",
      minute: "2-digit",
      hour12: true,
    }).format(createdAt);
  }

  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  const isYesterday =
    createdAt.getFullYear() === yesterday.getFullYear() &&
    createdAt.getMonth() === yesterday.getMonth() &&
    createdAt.getDate() === yesterday.getDate();

  if (isYesterday) return "Yesterday";

  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
  }).format(createdAt);
}

function getActionLabel(type: NotificationType) {
  if (type === NotificationType.DISPUTE_OPENED) return "Respond Now";
  if (
    type === NotificationType.ESCROW_CREATED ||
    type === NotificationType.ESCROW_FUNDED ||
    type === NotificationType.ESCROW_DELIVERED ||
    type === NotificationType.ESCROW_COMPLETED ||
    type === NotificationType.ESCROW_EXPIRED
  ) {
    return "View Deal Details";
  }
  return null;
}

function fallbackHrefForType(type: NotificationType) {
  if (
    type === NotificationType.ESCROW_CREATED ||
    type === NotificationType.ESCROW_FUNDED ||
    type === NotificationType.ESCROW_DELIVERED ||
    type === NotificationType.ESCROW_COMPLETED ||
    type === NotificationType.ESCROW_EXPIRED
  ) {
    return "/dashboard/escrows";
  }
  if (type === NotificationType.DISPUTE_OPENED || type === NotificationType.DISPUTE_RESOLVED) {
    return "/dashboard/disputes";
  }
  if (type === NotificationType.KYC_APPROVED || type === NotificationType.KYC_REJECTED) {
    return "/dashboard/settings";
  }
  return null;
}

function getNotificationVisuals(notification: NotificationItem) {
  if (notification.type === NotificationType.DISPUTE_OPENED) {
    return {
      critical: true,
      cardClass: "bg-[#FFDAD6]/35 hover:bg-[#FFDAD6]/50",
      iconContainerClass: "bg-[#FFDAD6] text-[#93000A]",
      icon: <Gavel className="h-6 w-6" />,
      dotClass: "bg-[#BA1A1A]",
      titleClass: "text-[#93000A]",
      timeClass: "text-[#BA1A1A] font-bold",
      messageClass: "text-[#93000A]",
      tagClass: "bg-[#BA1A1A] text-white",
      tagLabel: "Dispute",
      actionClass: "text-[#BA1A1A] font-extrabold",
    };
  }

  if (notification.type === NotificationType.KYC_APPROVED) {
    return {
      critical: false,
      cardClass: notification.read ? "bg-transparent hover:bg-[#F2F4ED] dark:bg-[#0B1227]" : "bg-white dark:bg-[#111A42] hover:bg-[#F2F4ED] dark:bg-[#0B1227]",
      iconContainerClass: "bg-[#C8F542] text-[#566E00]",
      icon: <ShieldCheck className="h-6 w-6" />,
      dotClass: "bg-[#006C52]",
      titleClass: "text-[#191C18] dark:text-[#EFF2EB]",
      timeClass: "text-[#747963] dark:text-[#8B97B5]",
      messageClass: "text-[#444935] dark:text-[#9EA8CC]",
      tagClass: "bg-[#C8F542] text-[#566E00]",
      tagLabel: "Account",
      actionClass: "text-[#006C52]",
    };
  }

  if (
    notification.type === NotificationType.ESCROW_CREATED ||
    notification.type === NotificationType.ESCROW_FUNDED ||
    notification.type === NotificationType.ESCROW_DELIVERED ||
    notification.type === NotificationType.ESCROW_COMPLETED ||
    notification.type === NotificationType.ESCROW_EXPIRED ||
    notification.type === NotificationType.PAYOUT_SENT
  ) {
    return {
      critical: false,
      cardClass: notification.read ? "bg-transparent hover:bg-[#F2F4ED] dark:bg-[#0B1227]" : "bg-white dark:bg-[#111A42] hover:bg-[#F2F4ED] dark:bg-[#0B1227]",
      iconContainerClass: notification.read
        ? "bg-[#E7E9E2] dark:bg-[#171F3D] text-[#747963] dark:text-[#8B97B5]"
        : "bg-[#85FB9A] text-[#007431]",
      icon: <Wallet className="h-6 w-6" />,
      dotClass: "bg-[#006C52]",
      titleClass: "text-[#191C18] dark:text-[#EFF2EB]",
      timeClass: "text-[#747963] dark:text-[#8B97B5]",
      messageClass: "text-[#444935] dark:text-[#9EA8CC]",
      tagClass: notification.read
        ? "bg-[#E7E9E2] dark:bg-[#171F3D] text-[#444935] dark:text-[#9EA8CC]"
        : "bg-[#73FCCF] text-[#007459]",
      tagLabel: "Transactional",
      actionClass: "text-[#006C52]",
    };
  }

  if (notification.type === NotificationType.DISPUTE_RESOLVED) {
    return {
      critical: false,
      cardClass: notification.read ? "bg-transparent hover:bg-[#F2F4ED] dark:bg-[#0B1227]" : "bg-white dark:bg-[#111A42] hover:bg-[#F2F4ED] dark:bg-[#0B1227]",
      iconContainerClass: "bg-[#73FCCF]/40 text-[#006C52]",
      icon: <Handshake className="h-6 w-6" />,
      dotClass: "bg-[#006C52]",
      titleClass: "text-[#191C18] dark:text-[#EFF2EB]",
      timeClass: "text-[#747963] dark:text-[#8B97B5]",
      messageClass: "text-[#444935] dark:text-[#9EA8CC]",
      tagClass: "bg-[#73FCCF] text-[#007459]",
      tagLabel: "Dispute",
      actionClass: "text-[#006C52]",
    };
  }

  if (notification.type === NotificationType.KYC_REJECTED) {
    return {
      critical: false,
      cardClass: notification.read ? "bg-transparent hover:bg-[#F2F4ED] dark:bg-[#0B1227]" : "bg-white dark:bg-[#111A42] hover:bg-[#F2F4ED] dark:bg-[#0B1227]",
      iconContainerClass: "bg-[#FFDAD6] text-[#93000A]",
      icon: <ShieldCheck className="h-6 w-6" />,
      dotClass: "bg-[#BA1A1A]",
      titleClass: "text-[#191C18] dark:text-[#EFF2EB]",
      timeClass: "text-[#747963] dark:text-[#8B97B5]",
      messageClass: "text-[#444935] dark:text-[#9EA8CC]",
      tagClass: "bg-[#FFDAD6] text-[#93000A]",
      tagLabel: "Account",
      actionClass: "text-[#93000A]",
    };
  }

  return {
    critical: false,
    cardClass: notification.read ? "bg-transparent hover:bg-[#F2F4ED] dark:bg-[#0B1227]" : "bg-white dark:bg-[#111A42] hover:bg-[#F2F4ED] dark:bg-[#0B1227]",
    iconContainerClass: "bg-[#E7E9E2] dark:bg-[#171F3D] text-[#747963] dark:text-[#8B97B5]",
    icon: <Lock className="h-6 w-6" />,
    dotClass: "bg-[#006C52]",
    titleClass: "text-[#191C18] dark:text-[#EFF2EB]",
    timeClass: "text-[#747963] dark:text-[#8B97B5]",
    messageClass: "text-[#444935] dark:text-[#9EA8CC]",
    tagClass: "bg-[#E7E9E2] dark:bg-[#171F3D] text-[#444935] dark:text-[#9EA8CC]",
    tagLabel: "Account",
    actionClass: "text-[#006C52]",
  };
}

