import Link from "next/link";
import { redirect } from "next/navigation";
import { ArrowLeft, Bell } from "lucide-react";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { NotificationsListClient } from "./list-client";

const PAGE_SIZE = 20;

export default async function NotificationsPage({
  searchParams,
}: {
  searchParams: Promise<{ page?: string }>;
}) {
  const session = await auth();
  if (!session?.user?.id) redirect("/auth/login");

  const { page: pageParam } = await searchParams;
  const page = Math.max(1, Number.parseInt(pageParam || "1", 10));
  const skip = (page - 1) * PAGE_SIZE;

  const [notifications, total, unreadCount] = await Promise.all([
    db.notification.findMany({
      where: { userId: session.user.id },
      orderBy: { createdAt: "desc" },
      skip,
      take: PAGE_SIZE,
      select: {
        id: true,
        title: true,
        message: true,
        link: true,
        read: true,
        createdAt: true,
      },
    }),
    db.notification.count({
      where: { userId: session.user.id },
    }),
    db.notification.count({
      where: { userId: session.user.id, read: false },
    }),
  ]);

  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));

  return (
    <div className="min-h-screen bg-sd-bg-dark p-6 lg:p-10">
      <div className="max-w-5xl mx-auto space-y-6">
        <Link
          href="/dashboard"
          className="inline-flex items-center gap-2 text-sd-text-muted hover:text-sd-text text-sm transition-colors"
        >
          <ArrowLeft className="w-4 h-4" /> Back to Dashboard
        </Link>

        <div>
          <h1 className="text-2xl font-bold flex items-center gap-2">
            <Bell className="w-6 h-6 text-sd-primary-light" />
            Notifications
          </h1>
          <p className="text-sd-text-muted text-sm mt-1">
            Your escrow, dispute, payout, and system updates.
          </p>
        </div>

        <NotificationsListClient
          initialNotifications={notifications.map((notification) => ({
            ...notification,
            createdAt: notification.createdAt.toISOString(),
          }))}
          initialUnreadCount={unreadCount}
        />

        {totalPages > 1 && (
          <div className="flex items-center justify-between text-sm">
            <p className="text-sd-text-muted">
              Page {page} of {totalPages}
            </p>
            <div className="flex items-center gap-2">
              {page > 1 ? (
                <Link
                  href={`/dashboard/notifications?page=${page - 1}`}
                  className="px-3 py-1.5 rounded-md border border-sd-border text-sd-text-muted hover:text-sd-text"
                >
                  Previous
                </Link>
              ) : (
                <span className="px-3 py-1.5 rounded-md border border-sd-border text-sd-text-muted/60">
                  Previous
                </span>
              )}
              {page < totalPages ? (
                <Link
                  href={`/dashboard/notifications?page=${page + 1}`}
                  className="px-3 py-1.5 rounded-md border border-sd-border text-sd-text-muted hover:text-sd-text"
                >
                  Next
                </Link>
              ) : (
                <span className="px-3 py-1.5 rounded-md border border-sd-border text-sd-text-muted/60">
                  Next
                </span>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
