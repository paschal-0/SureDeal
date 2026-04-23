import Link from "next/link";
import { redirect } from "next/navigation";
import {
  Bell,
  Handshake,
  Home,
  Menu,
  Settings,
  UserCircle2,
} from "lucide-react";
import { NotificationType, Prisma } from "@prisma/client";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { NotificationsListClient } from "./list-client";

const PAGE_SIZE = 20;

type NotificationView = "all" | "unread" | "transactional" | "account";

const VIEW_FILTERS: Array<{ label: string; value: NotificationView }> = [
  { label: "All", value: "all" },
  { label: "Unread", value: "unread" },
  { label: "Transactional", value: "transactional" },
  { label: "Account", value: "account" },
];

const TRANSACTIONAL_TYPES: NotificationType[] = [
  NotificationType.ESCROW_CREATED,
  NotificationType.ESCROW_FUNDED,
  NotificationType.ESCROW_DELIVERED,
  NotificationType.ESCROW_COMPLETED,
  NotificationType.ESCROW_EXPIRED,
  NotificationType.PAYOUT_SENT,
  NotificationType.DISPUTE_OPENED,
  NotificationType.DISPUTE_RESOLVED,
];

const ACCOUNT_TYPES: NotificationType[] = [
  NotificationType.KYC_APPROVED,
  NotificationType.KYC_REJECTED,
  NotificationType.SYSTEM,
];

function buildNotificationsHref(params: {
  page?: number;
  view?: NotificationView;
  q?: string;
}) {
  const query = new URLSearchParams();

  if (params.page && params.page > 1) {
    query.set("page", params.page.toString());
  }
  if (params.view && params.view !== "all") {
    query.set("view", params.view);
  }
  if (params.q?.trim()) {
    query.set("q", params.q.trim());
  }

  const queryString = query.toString();
  return queryString ? `/dashboard/notifications?${queryString}` : "/dashboard/notifications";
}

export default async function NotificationsPage({
  searchParams,
}: {
  searchParams: Promise<{ page?: string; view?: string; q?: string }>;
}) {
  const session = await auth();
  if (!session?.user?.id) redirect("/session-expired");

  const params = await searchParams;
  const pageValue = Number.parseInt(params.page || "1", 10);
  const page = Number.isFinite(pageValue) && pageValue > 0 ? pageValue : 1;
  const viewFilter: NotificationView =
    params.view === "unread" || params.view === "transactional" || params.view === "account"
      ? params.view
      : "all";
  const searchQuery = (params.q || "").trim().slice(0, 80);
  const skip = (page - 1) * PAGE_SIZE;

  const typeScope: Prisma.NotificationWhereInput =
    viewFilter === "transactional"
      ? { type: { in: TRANSACTIONAL_TYPES } }
      : viewFilter === "account"
        ? { type: { in: ACCOUNT_TYPES } }
        : {};

  const where: Prisma.NotificationWhereInput = {
    userId: session.user.id,
    ...(viewFilter === "unread" ? { read: false } : {}),
    ...typeScope,
    ...(searchQuery
      ? {
          OR: [
            { title: { contains: searchQuery, mode: "insensitive" } },
            { message: { contains: searchQuery, mode: "insensitive" } },
          ],
        }
      : {}),
  };

  const [notifications, total, unreadCount] = await Promise.all([
    db.notification.findMany({
      where,
      orderBy: { createdAt: "desc" },
      skip,
      take: PAGE_SIZE,
      select: {
        id: true,
        type: true,
        title: true,
        message: true,
        link: true,
        read: true,
        createdAt: true,
      },
    }),
    db.notification.count({
      where,
    }),
    db.notification.count({
      where: { userId: session.user.id, read: false },
    }),
  ]);

  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const nextPageHref =
    page < totalPages
      ? buildNotificationsHref({
          page: page + 1,
          view: viewFilter,
          q: searchQuery,
        })
      : null;

  return (
    <div className="min-h-screen bg-[#F8FAF3] dark:bg-[#050813] pb-28 text-[#191C18] dark:text-[#EFF2EB] md:pb-0">
      <header className="sticky top-0 z-50 border-b border-[#C4C9AF] dark:border-[#2A3550]/20 bg-[#F8FAF3] dark:bg-[#050813]/70 backdrop-blur-xl">
        <div className="mx-auto flex w-full max-w-screen-2xl items-center justify-between px-4 py-4 sm:px-6 md:px-8">
          <div className="flex items-center gap-4 sm:gap-8">
            <span className="font-headline text-2xl font-black tracking-tighter sm:text-3xl">SureDeal</span>
            <nav className="hidden items-center gap-6 md:flex">
              <Link
                href="/dashboard"
                className="font-headline text-sm font-semibold tracking-tight text-[#191C18] dark:text-[#EFF2EB]/60 transition-colors hover:text-[#006C52]"
              >
                Dashboard
              </Link>
              <Link
                href="/dashboard/escrows"
                className="font-headline text-sm font-semibold tracking-tight text-[#191C18] dark:text-[#EFF2EB]/60 transition-colors hover:text-[#006C52]"
              >
                Escrows
              </Link>
              <Link
                href="/dashboard/disputes"
                className="font-headline text-sm font-semibold tracking-tight text-[#191C18] dark:text-[#EFF2EB]/60 transition-colors hover:text-[#006C52]"
              >
                Disputes
              </Link>
            </nav>
          </div>

          <div className="flex items-center gap-3 sm:gap-4">
            <Link href="/dashboard/notifications" className="p-2 text-[#191C18] dark:text-[#EFF2EB]/60 transition-colors hover:text-[#006C52]">
              <Bell className="h-5 w-5" />
            </Link>
            <Link href="/dashboard/settings" className="p-2 text-[#191C18] dark:text-[#EFF2EB]/60 transition-colors hover:text-[#006C52]">
              <Settings className="h-5 w-5" />
            </Link>
            <Link
              href="/dashboard/settings"
              className="flex h-10 w-10 items-center justify-center rounded-full bg-[#1E2430] text-sm font-bold text-white ring-2 ring-[#C8F542]"
            >
              {session.user.name?.[0] ? (
                session.user.name[0].toUpperCase()
              ) : (
                <UserCircle2 className="h-5 w-5" />
              )}
            </Link>
            <Link
              href="/dashboard/escrows/new"
              className="hidden rounded-full bg-[#C8F542] px-6 py-2 text-base font-headline font-semibold text-[#566E00] transition-opacity hover:opacity-90 md:inline-flex"
            >
              Create Deal
            </Link>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-4xl px-4 py-8 sm:px-6 md:py-12">
        <NotificationsListClient
          initialNotifications={notifications.map((notification) => ({
            ...notification,
            createdAt: notification.createdAt.toISOString(),
          }))}
          currentFilter={viewFilter}
          filterLinks={VIEW_FILTERS.map((filter) => ({
            label: filter.label,
            href: buildNotificationsHref({ view: filter.value, q: searchQuery }),
            active: filter.value === viewFilter,
          }))}
          nextPageHref={nextPageHref}
          searchQuery={searchQuery}
          initialUnreadCount={unreadCount}
          total={total}
        />
      </main>

      <nav className="fixed bottom-0 left-0 z-50 flex w-full items-center justify-around rounded-t-[32px] border-t border-[#C4C9AF] bg-white px-4 pb-8 pt-4 shadow-[0_-10px_40px_rgba(25,28,24,0.05)] backdrop-blur-2xl dark:border-[#2A3550]/20 dark:bg-[#111A42]/80 md:hidden">
        <Link
          href="/dashboard"
          className="flex flex-col items-center justify-center text-[#191C18] dark:text-[#EFF2EB]/40 transition-transform active:scale-90"
        >
          <Home className="h-5 w-5" />
          <span className="mt-1 text-[10px] font-bold uppercase tracking-widest">Home</span>
        </Link>
        <Link
          href="/dashboard/escrows"
          className="flex flex-col items-center justify-center text-[#191C18] dark:text-[#EFF2EB]/40 transition-transform active:scale-90"
        >
          <Handshake className="h-5 w-5" />
          <span className="mt-1 text-[10px] font-bold uppercase tracking-widest">Deals</span>
        </Link>
        <Link
          href="/dashboard/notifications"
          className="-mt-10 flex h-14 w-14 items-center justify-center rounded-full bg-[#C8F542] text-[#191C18] dark:text-[#EFF2EB] shadow-lg shadow-[#C8F542]/40 transition-transform active:scale-90"
        >
          <Bell className="h-5 w-5" />
        </Link>
        <Link
          href="/dashboard/settings"
          className="flex flex-col items-center justify-center text-[#191C18] dark:text-[#EFF2EB]/40 transition-transform active:scale-90"
        >
          <Menu className="h-5 w-5" />
          <span className="mt-1 text-[10px] font-bold uppercase tracking-widest">Menu</span>
        </Link>
      </nav>
    </div>
  );
}


