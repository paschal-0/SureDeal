import Link from "next/link";
import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { getUserEscrows } from "@/lib/escrow-engine";
import { hasAdminPermission } from "@/lib/rbac";
import { formatCurrency, getInitials, getStatusLabel } from "@/lib/utils";
import {
  Bell,
  CalendarDays,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Circle,
  Clock3,
  Gavel,
  Menu,
  MoreHorizontal,
  Package,
  Plus,
  Search,
  Settings,
  ShieldCheck,
  Zap,
} from "lucide-react";
import { EscrowStatus, Prisma } from "@prisma/client";

const PAGE_SIZE = 10;

type RoleFilter = "buyer" | "seller" | "both";

const STATUS_TABS: Array<{ label: string; value: "ALL" | EscrowStatus }> = [
  { label: "All Escrows", value: "ALL" },
  { label: "Active", value: EscrowStatus.FUNDED },
  { label: "Pending", value: EscrowStatus.AWAITING_PAYMENT },
  { label: "Completed", value: EscrowStatus.COMPLETED },
  { label: "Dispute", value: EscrowStatus.DISPUTED },
];

function buildEscrowHref(params: {
  page?: number;
  status?: "ALL" | EscrowStatus;
  role?: RoleFilter;
  q?: string;
  userId?: string;
}) {
  const query = new URLSearchParams();

  if (params.page && params.page > 1) query.set("page", String(params.page));
  if (params.status && params.status !== "ALL") query.set("status", params.status);
  if (params.role && params.role !== "both") query.set("role", params.role);
  if (params.q?.trim()) query.set("q", params.q.trim());
  if (params.userId?.trim()) query.set("userId", params.userId.trim());

  const queryString = query.toString();
  return queryString ? `/dashboard/escrows?${queryString}` : "/dashboard/escrows";
}

function statusPillClasses(status: EscrowStatus) {
  if (status === EscrowStatus.DISPUTED) return "bg-[#FFDAD6] text-[#93000A]";
  if (status === EscrowStatus.COMPLETED || status === EscrowStatus.SETTLED)
    return "bg-[#73FCCF] text-[#007459]";
  if (status === EscrowStatus.AWAITING_PAYMENT || status === EscrowStatus.CREATED)
    return "bg-[#C8F542] text-[#566E00]";
  if (status === EscrowStatus.REFUNDED || status === EscrowStatus.RESOLVED_REFUND)
    return "bg-[#FFE0B2] text-[#9A4D00]";
  return "bg-[#85FB9A] text-[#007431]";
}

function rowIcon(status: EscrowStatus) {
  if (status === EscrowStatus.DISPUTED) {
    return {
      icon: <Gavel className="h-4 w-4" />,
      bg: "bg-[#FFDAD6]",
      fg: "text-[#BA1A1A]",
    };
  }
  if (
    status === EscrowStatus.AWAITING_PAYMENT ||
    status === EscrowStatus.CREATED ||
    status === EscrowStatus.DELIVERED
  ) {
    return {
      icon: <Clock3 className="h-4 w-4" />,
      bg: "bg-[#E9F2C7]",
      fg: "text-[#4F6600]",
    };
  }
  if (status === EscrowStatus.COMPLETED || status === EscrowStatus.SETTLED) {
    return {
      icon: <CheckCircle2 className="h-4 w-4" />,
      bg: "bg-[#C9F6E7]",
      fg: "text-[#007459]",
    };
  }
  return {
    icon: <Package className="h-4 w-4" />,
    bg: "bg-[#D7F8EC]",
    fg: "text-[#006C52]",
  };
}

export default async function EscrowsListPage({
  searchParams,
}: {
  searchParams: Promise<{
    status?: string;
    role?: string;
    q?: string;
    page?: string;
    userId?: string;
  }>;
}) {
  const session = await auth();
  if (!session?.user?.id) redirect("/session-expired");

  const isAdmin = hasAdminPermission(session.user.role, "ESCROW_GLOBAL_READ");
  const params = await searchParams;

  const pageValue = Number.parseInt(params.page || "1", 10);
  const page = Number.isFinite(pageValue) && pageValue > 0 ? pageValue : 1;

  const parsedStatus =
    params.status && Object.values(EscrowStatus).includes(params.status as EscrowStatus)
      ? (params.status as EscrowStatus)
      : undefined;

  const roleFilter: RoleFilter =
    !isAdmin && (params.role === "buyer" || params.role === "seller") ? params.role : "both";
  const searchQuery = (params.q || "").trim().slice(0, 80);
  const adminUserIdFilter = isAdmin ? (params.userId || "").trim().slice(0, 80) : "";

  const roleScope: Prisma.EscrowWhereInput =
    roleFilter === "buyer"
      ? { buyerId: session.user.id }
      : roleFilter === "seller"
        ? { sellerId: session.user.id }
        : { OR: [{ buyerId: session.user.id }, { sellerId: session.user.id }] };

  const baseWhere: Prisma.EscrowWhereInput = isAdmin
    ? adminUserIdFilter
      ? { OR: [{ buyerId: adminUserIdFilter }, { sellerId: adminUserIdFilter }] }
      : {}
    : roleScope;

  const [listResult, totalVolumeAggregate, pendingCount, disputedCount] = await Promise.all([
    getUserEscrows(session.user.id, {
      status: parsedStatus,
      role: roleFilter,
      page,
      limit: PAGE_SIZE,
      q: searchQuery || undefined,
      includeAll: isAdmin,
      userIdFilter: adminUserIdFilter || undefined,
    }),
    db.escrow.aggregate({
      where: baseWhere,
      _sum: { amount: true },
    }),
    db.escrow.count({
      where: {
        AND: [baseWhere, { status: EscrowStatus.AWAITING_PAYMENT }],
      },
    }),
    db.escrow.count({
      where: {
        AND: [baseWhere, { status: EscrowStatus.DISPUTED }],
      },
    }),
  ]);

  const { escrows, total, totalPages } = listResult;
  const start = total === 0 ? 0 : (page - 1) * PAGE_SIZE + 1;
  const end = total === 0 ? 0 : Math.min(page * PAGE_SIZE, total);
  const totalVolume = totalVolumeAggregate._sum.amount || BigInt(0);
  const activeTab = parsedStatus || "ALL";

  const pageNumbers = Array.from(
    { length: Math.min(totalPages, 3) },
    (_, idx) => Math.max(1, Math.min(totalPages - 2, page - 1)) + idx
  ).filter((value, idx, arr) => value >= 1 && value <= totalPages && arr.indexOf(value) === idx);

  return (
    <div className="min-h-screen bg-[#F8FAF3] dark:bg-[#050813] pb-28 text-[#191C18] dark:text-[#EFF2EB] md:pb-0">
      <nav className="sticky top-0 z-50 border-b border-[#C4C9AF] dark:border-[#2A3550]/20 bg-[#F8FAF3] dark:bg-[#050813]/70 backdrop-blur-xl">
        <div className="mx-auto flex w-full max-w-screen-2xl items-center justify-between px-4 py-4 sm:px-6 md:px-8">
          <div className="flex items-center gap-4 sm:gap-8 md:gap-12">
            <span className="font-headline text-2xl font-black tracking-tighter sm:text-3xl">
              SureDeal
            </span>
            <div className="hidden items-center gap-8 md:flex">
              <Link
                href="/dashboard"
                className="font-headline text-sm font-semibold tracking-tight text-[#191C18] dark:text-[#EFF2EB]/60 transition-colors hover:text-[#006C52]"
              >
                Dashboard
              </Link>
              <Link
                href="/dashboard/escrows"
                className="border-b-2 border-[#C8F542] font-headline text-sm font-semibold tracking-tight text-[#006C52]"
              >
                Escrows
              </Link>
              <Link
                href="/dashboard/disputes"
                className="font-headline text-sm font-semibold tracking-tight text-[#191C18] dark:text-[#EFF2EB]/60 transition-colors hover:text-[#006C52]"
              >
                Disputes
              </Link>
            </div>
          </div>

          <div className="flex items-center gap-3 sm:gap-4">
            <form method="GET" className="hidden items-center rounded-full border border-[#191C18]/40 bg-[#F2F4ED] dark:bg-[#0B1227] px-4 py-2 lg:flex">
              <Search className="h-4 w-4 text-[#747963] dark:text-[#8B97B5]" />
              <input
                type="search"
                name="q"
                placeholder="Search deals..."
                defaultValue={searchQuery}
                className="ml-2 w-44 border-none bg-transparent text-sm font-medium text-[#191C18] dark:text-[#EFF2EB] placeholder:text-[#747963] dark:text-[#8B97B5] focus:ring-0"
              />
              {parsedStatus ? <input type="hidden" name="status" value={parsedStatus} /> : null}
              {roleFilter !== "both" ? <input type="hidden" name="role" value={roleFilter} /> : null}
              {isAdmin && adminUserIdFilter ? (
                <input type="hidden" name="userId" value={adminUserIdFilter} />
              ) : null}
            </form>
            <Link href="/dashboard/notifications">
              <Bell className="h-5 w-5 text-[#191C18] dark:text-[#EFF2EB]" />
            </Link>
            <Link href="/dashboard/settings">
              <Settings className="h-5 w-5 text-[#191C18] dark:text-[#EFF2EB]" />
            </Link>
            <Link
              href="/dashboard/settings"
              className="ml-1 flex h-10 w-10 items-center justify-center rounded-full bg-[#0A2442] text-sm font-bold text-white ring-2 ring-[#C8F542]"
            >
              {(session.user.name?.[0] || "U").toUpperCase()}
            </Link>
          </div>
        </div>
      </nav>

      <main className="mx-auto max-w-screen-2xl px-4 pb-24 pt-8 sm:px-6 md:px-8 md:pt-12">
        <header className="mb-12 flex flex-col gap-8 md:flex-row md:items-end md:justify-between">
          <div className="max-w-2xl">
            <h1 className="font-headline text-4xl font-bold leading-tight tracking-tighter sm:text-5xl md:text-6xl">
              Browse Your <span className="text-[#006C52]">Escrow</span> Vaults
            </h1>
            <p className="mt-4 text-base leading-relaxed text-[#444935] dark:text-[#9EA8CC] opacity-80 sm:text-lg">
              Track and manage all your secure transactions in one place. Your digital sanctuary for
              high-confidence deal-making.
            </p>
          </div>

          {!isAdmin ? (
            <Link
              href="/dashboard/escrows/new"
              className="inline-flex w-full items-center justify-center gap-2 self-start rounded-full bg-[#C8F542] px-8 py-4 font-bold text-[#566E00] transition-all hover:shadow-lg hover:shadow-[#C8F542]/25 active:scale-95 sm:w-auto"
            >
              <Plus className="h-4 w-4" />
              New Escrow
            </Link>
          ) : null}
        </header>

        <section className="mb-12 grid grid-cols-1 gap-6 md:grid-cols-4">
          <div className="relative overflow-hidden rounded-[32px] bg-[#EDEFE8] dark:bg-[#111A42] p-5 sm:p-8 md:col-span-2">
            <div className="pointer-events-none absolute right-8 top-4 opacity-10">
              <Circle className="h-28 w-28 stroke-[1.1]" />
            </div>
            <p className="font-label text-sm font-bold uppercase tracking-[0.2em] text-[#444935] dark:text-[#9EA8CC]">
              Total Vault Volume
            </p>
            <div className="mt-6 flex items-baseline gap-2">
              <span className="font-ledger text-3xl font-bold tracking-tighter sm:text-4xl md:text-5xl">
                {formatCurrency(totalVolume)}
              </span>
              <span className="font-ledger text-lg font-bold text-[#007431] sm:text-2xl md:text-base">+12.4%</span>
            </div>
            <div className="mt-8 flex items-center gap-2">
              <div className="h-2 w-full overflow-hidden rounded-full bg-[#D9DBD4]">
                <div className="h-full w-2/3 rounded-full bg-gradient-to-r from-[#C8F542] to-[#73FCCF]" />
              </div>
              <span className="font-ledger text-xs font-medium text-[#444935] dark:text-[#9EA8CC]">68%</span>
            </div>
          </div>

          <div className="rounded-[32px] border border-[#191C18]/30 bg-white dark:bg-[#111A42] p-5 sm:p-8">
            <p className="font-label text-sm font-bold uppercase tracking-[0.2em] text-[#444935] dark:text-[#9EA8CC]">
              Pending Approval
            </p>
            <p className="mt-4 font-ledger text-3xl font-bold sm:text-4xl md:text-5xl">{pendingCount}</p>
            <p className="mt-2 text-sm text-[#444935] dark:text-[#9EA8CC]">Awaiting your counter-signature</p>
          </div>

          <div className="relative overflow-hidden rounded-[32px] border border-[#191C18]/30 bg-white dark:bg-[#111A42] p-5 sm:p-8">
            <div className="pointer-events-none absolute inset-0 bg-gradient-to-br from-[#3ECFA5]/8 to-transparent" />
            <p className="font-label text-sm font-bold uppercase tracking-[0.2em] text-[#444935] dark:text-[#9EA8CC]">
              Network Health
            </p>
            <div className="mt-5 flex items-center gap-3">
              <div className="flex h-12 w-12 items-center justify-center rounded-full bg-[#73FCCF]/35 text-[#006C52]">
                <ShieldCheck className="h-5 w-5" />
              </div>
              <div>
                <p className="text-lg font-bold leading-none sm:text-2xl md:text-3xl">99.9%</p>
                <p className="font-label text-[10px] font-bold uppercase tracking-[0.2em] text-[#006C52]">
                  Active Nodes
                </p>
              </div>
            </div>
          </div>
        </section>

        <section className="mb-8 rounded-[24px] bg-white dark:bg-[#111A42] p-4 shadow-sm">
          <div className="flex flex-col items-start justify-between gap-4 lg:flex-row lg:items-center">
            <div className="flex w-full flex-wrap gap-1 rounded-3xl bg-[#F2F4ED] p-1.5 dark:bg-[#0B1227] lg:w-auto lg:flex-nowrap lg:rounded-full">
              {STATUS_TABS.map((tab) => {
                const isActive =
                  (tab.value === "ALL" && activeTab === "ALL") || tab.value === activeTab;
                return (
                  <Link
                    key={tab.value}
                    href={buildEscrowHref({
                      status: tab.value,
                      q: searchQuery,
                      role: roleFilter,
                      userId: adminUserIdFilter,
                    })}
                    className={`rounded-full px-4 py-2 text-sm transition-colors sm:px-5 lg:px-6 ${
                      isActive
                        ? "bg-[#C8F542] font-bold text-[#566E00]"
                        : "font-medium text-[#444935] dark:text-[#9EA8CC] hover:text-[#191C18] dark:text-[#EFF2EB]"
                    }`}
                  >
                    {tab.label}
                  </Link>
                );
              })}
            </div>

            <button className="inline-flex items-center gap-2 rounded-full bg-[#F2F4ED] dark:bg-[#0B1227] px-4 py-2.5 text-sm font-medium text-[#191C18] dark:text-[#EFF2EB]">
              <CalendarDays className="h-4 w-4 text-[#444935] dark:text-[#9EA8CC]" />
              Last 30 Days
            </button>
          </div>
        </section>

        <section className="overflow-hidden rounded-[40px] border border-[#191C18]/35 bg-white dark:bg-[#111A42] shadow-[0_20px_50px_rgba(25,28,24,0.02)]">
          <div className="space-y-3 p-4 md:hidden">
            {escrows.length === 0 ? (
              <div className="rounded-2xl px-4 py-10 text-center">
                <p className="text-lg font-semibold">No escrows found</p>
                <p className="mt-2 text-sm text-[#444935] dark:text-[#9EA8CC]">
                  {isAdmin
                    ? "Adjust your filters to inspect escrow activity."
                    : "Adjust your filters or create a new escrow to get started."}
                </p>
              </div>
            ) : (
              escrows.map((escrow) => {
                const iconConfig = rowIcon(escrow.status);
                const counterparty =
                  escrow.buyerId === session.user.id
                    ? escrow.seller
                    : escrow.sellerId === session.user.id
                      ? escrow.buyer
                      : escrow.buyer;

                return (
                  <Link
                    key={escrow.id}
                    href={`/dashboard/escrows/${escrow.id}`}
                    className="block rounded-2xl border border-[#E7E9E2] px-4 py-4 dark:border-[#2A3550]/30"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-center gap-3">
                        <div
                          className={`flex h-9 w-9 items-center justify-center rounded-lg ${iconConfig.bg} ${iconConfig.fg}`}
                        >
                          {iconConfig.icon}
                        </div>
                        <div>
                          <p className="line-clamp-2 text-sm font-semibold">{escrow.title}</p>
                          <p className="font-mono text-[10px] text-[#747963] dark:text-[#8B97B5]">
                            #{escrow.id.slice(0, 8).toUpperCase()}
                          </p>
                        </div>
                      </div>
                      <span
                        className={`inline-flex items-center rounded-full px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider ${statusPillClasses(
                          escrow.status
                        )}`}
                      >
                        {getStatusLabel(escrow.status)}
                      </span>
                    </div>
                    <div className="mt-3 flex items-center justify-between">
                      <span className="text-xs text-[#747963] dark:text-[#8B97B5]">
                        {counterparty.name || counterparty.email}
                      </span>
                      <span className="font-mono text-base font-bold">
                        {formatCurrency(escrow.amount)}
                      </span>
                    </div>
                  </Link>
                );
              })
            )}
          </div>

          <div className="hidden overflow-x-auto lg:block">
            <table className="w-full min-w-[980px] border-separate border-spacing-0 text-left">
              <thead className="sticky top-0 z-10 bg-white dark:bg-[#111A42]/90 backdrop-blur-md">
                <tr>
                  <th className="border-b border-[#E7E9E2] px-8 py-5 font-label text-[10px] font-bold uppercase tracking-[0.2em] text-[#444935] dark:text-[#9EA8CC]">
                    Title
                  </th>
                  <th className="border-b border-[#E7E9E2] px-6 py-5 font-label text-[10px] font-bold uppercase tracking-[0.2em] text-[#444935] dark:text-[#9EA8CC]">
                    Counterparty
                  </th>
                  <th className="border-b border-[#E7E9E2] px-6 py-5 font-label text-[10px] font-bold uppercase tracking-[0.2em] text-[#444935] dark:text-[#9EA8CC]">
                    Amount
                  </th>
                  <th className="border-b border-[#E7E9E2] px-6 py-5 font-label text-[10px] font-bold uppercase tracking-[0.2em] text-[#444935] dark:text-[#9EA8CC]">
                    Status
                  </th>
                  <th className="border-b border-[#E7E9E2] px-6 py-5 font-label text-[10px] font-bold uppercase tracking-[0.2em] text-[#444935] dark:text-[#9EA8CC]">
                    Updated
                  </th>
                  <th className="border-b border-[#E7E9E2] px-8 py-5 text-right font-label text-[10px] font-bold uppercase tracking-[0.2em] text-[#444935] dark:text-[#9EA8CC]">
                    Actions
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E7E9E2]/70">
                {escrows.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-8 py-20 text-center">
                      <p className="text-xl font-semibold">No escrows found</p>
                      <p className="mt-2 text-sm text-[#444935] dark:text-[#9EA8CC]">
                        {isAdmin
                          ? "Adjust your filters to inspect escrow activity."
                          : "Adjust your filters or create a new escrow to get started."}
                      </p>
                    </td>
                  </tr>
                ) : (
                  escrows.map((escrow) => {
                    const iconConfig = rowIcon(escrow.status);
                    const counterparty =
                      escrow.buyerId === session.user.id
                        ? escrow.seller
                        : escrow.sellerId === session.user.id
                          ? escrow.buyer
                          : escrow.buyer;

                    return (
                      <tr key={escrow.id} className="group transition-colors hover:bg-[#F2F4ED] dark:bg-[#0B1227]/50">
                        <td className="px-8 py-6">
                          <div className="flex items-center gap-4">
                            <div
                              className={`flex h-10 w-10 items-center justify-center rounded-lg ${iconConfig.bg} ${iconConfig.fg}`}
                            >
                              {iconConfig.icon}
                            </div>
                            <div>
                              <p className="text-2xl font-bold leading-tight md:text-base">{escrow.title}</p>
                              <p className="font-mono text-xs text-[#444935] dark:text-[#9EA8CC]">
                                #{escrow.id.slice(0, 8).toUpperCase()}
                              </p>
                            </div>
                          </div>
                        </td>

                        <td className="px-6 py-6">
                          <div className="flex items-center gap-3">
                            <div className="flex h-8 w-8 items-center justify-center rounded-full bg-[#EDEFE8] dark:bg-[#111A42] text-[10px] font-bold">
                              {getInitials(counterparty.name || counterparty.email)}
                            </div>
                            <span className="text-sm font-medium text-[#191C18] dark:text-[#EFF2EB]">
                              {counterparty.name || counterparty.email}
                            </span>
                          </div>
                        </td>

                        <td className="px-6 py-6">
                          <span className="font-mono text-2xl font-bold md:text-sm">
                            {formatCurrency(escrow.amount)}
                          </span>
                        </td>

                        <td className="px-6 py-6">
                          <span
                            className={`inline-flex items-center rounded-full px-3 py-1 text-[10px] font-bold uppercase tracking-wider ${statusPillClasses(
                              escrow.status
                            )}`}
                          >
                            <span className="mr-1.5 h-1.5 w-1.5 rounded-full bg-current opacity-80" />
                            {getStatusLabel(escrow.status)}
                          </span>
                        </td>

                        <td className="px-6 py-6">
                          <span className="text-xs font-medium text-[#444935] dark:text-[#9EA8CC]">
                            {new Date(escrow.updatedAt).toLocaleDateString("en-US", {
                              month: "short",
                              day: "numeric",
                              year: "numeric",
                            })}
                          </span>
                        </td>

                        <td className="px-8 py-6 text-right">
                          <Link
                            href={`/dashboard/escrows/${escrow.id}`}
                            className="inline-flex h-9 w-9 items-center justify-center rounded-full text-[#444935] dark:text-[#9EA8CC] transition-colors hover:bg-[#EDEFE8] dark:bg-[#111A42]"
                          >
                            <MoreHorizontal className="h-5 w-5" />
                          </Link>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>

          <div className="flex flex-col items-start justify-between gap-4 border-t border-[#E7E9E2] px-4 py-4 sm:px-8 sm:py-6 md:flex-row md:items-center">
            <span className="text-sm font-medium text-[#444935] dark:text-[#9EA8CC]">
              Showing {start} to {end} of {total} escrows
            </span>

            <div className="flex items-center gap-1 sm:gap-2">
              {page > 1 ? (
                <Link
                  href={buildEscrowHref({
                    page: page - 1,
                    status: parsedStatus ?? "ALL",
                    q: searchQuery,
                    role: roleFilter,
                    userId: adminUserIdFilter,
                  })}
                  className="inline-flex h-10 w-10 items-center justify-center rounded-full text-[#191C18] dark:text-[#EFF2EB] transition-colors hover:bg-[#F2F4ED] dark:bg-[#0B1227]"
                >
                  <ChevronLeft className="h-4 w-4" />
                </Link>
              ) : (
                <span className="inline-flex h-10 w-10 items-center justify-center rounded-full text-[#A9AE99]">
                  <ChevronLeft className="h-4 w-4" />
                </span>
              )}

              {pageNumbers.map((pageNum) => (
                <Link
                  key={pageNum}
                  href={buildEscrowHref({
                    page: pageNum,
                    status: parsedStatus ?? "ALL",
                    q: searchQuery,
                    role: roleFilter,
                    userId: adminUserIdFilter,
                  })}
                  className={`inline-flex h-10 w-10 items-center justify-center rounded-full text-sm font-bold ${
                    pageNum === page
                      ? "bg-[#C8F542] text-[#566E00]"
                      : "text-[#191C18] dark:text-[#EFF2EB] transition-colors hover:bg-[#F2F4ED] dark:bg-[#0B1227]"
                  }`}
                >
                  {pageNum}
                </Link>
              ))}

              {page < totalPages ? (
                <Link
                  href={buildEscrowHref({
                    page: page + 1,
                    status: parsedStatus ?? "ALL",
                    q: searchQuery,
                    role: roleFilter,
                    userId: adminUserIdFilter,
                  })}
                  className="inline-flex h-10 w-10 items-center justify-center rounded-full text-[#191C18] dark:text-[#EFF2EB] transition-colors hover:bg-[#F2F4ED] dark:bg-[#0B1227]"
                >
                  <ChevronRight className="h-4 w-4" />
                </Link>
              ) : (
                <span className="inline-flex h-10 w-10 items-center justify-center rounded-full text-[#A9AE99]">
                  <ChevronRight className="h-4 w-4" />
                </span>
              )}
            </div>
          </div>
        </section>
      </main>

      <nav className="fixed bottom-0 left-0 z-50 flex w-full items-center justify-around rounded-t-[32px] border-t border-[#C4C9AF] dark:border-[#2A3550]/20 bg-white dark:bg-[#111A42]/80 px-6 pb-8 pt-4 shadow-[0_-10px_40px_rgba(25,28,24,0.05)] backdrop-blur-2xl md:hidden">
        <Link
          href="/dashboard"
          className="flex flex-col items-center justify-center text-[#191C18] dark:text-[#EFF2EB]/40 transition-transform active:scale-90"
        >
          <Package className="h-5 w-5" />
          <span className="mt-1 text-[10px] font-bold uppercase tracking-widest">Home</span>
        </Link>
        <Link
          href="/dashboard/escrows"
          className="-mt-10 flex h-14 w-14 flex-col items-center justify-center rounded-full bg-[#C8F542] text-[#191C18] dark:text-[#EFF2EB] shadow-lg shadow-[#C8F542]/40 transition-transform active:scale-90"
        >
          <Package className="h-5 w-5" />
          <span className="text-[10px] font-bold uppercase tracking-widest">Deals</span>
        </Link>
        <Link
          href="/dashboard/notifications"
          className="flex flex-col items-center justify-center text-[#191C18] dark:text-[#EFF2EB]/40 transition-transform active:scale-90"
        >
          <Bell className="h-5 w-5" />
          <span className="mt-1 text-[10px] font-bold uppercase tracking-widest">Alerts</span>
        </Link>
        <Link
          href="/dashboard/settings"
          className="flex flex-col items-center justify-center text-[#191C18] dark:text-[#EFF2EB]/40 transition-transform active:scale-90"
        >
          <Menu className="h-5 w-5" />
          <span className="mt-1 text-[10px] font-bold uppercase tracking-widest">Menu</span>
        </Link>
      </nav>

      <div className="pointer-events-none fixed bottom-12 right-12 hidden xl:flex">
        <div className="pointer-events-auto rounded-2xl border border-[#191C18]/40 bg-white dark:bg-[#111A42]/90 p-4 shadow-2xl backdrop-blur-xl">
          <div className="mb-4 flex items-center gap-3">
            <div className="flex h-8 w-8 items-center justify-center rounded-full bg-[#006C52] text-white">
              <Zap className="h-4 w-4" />
            </div>
            <span className="font-label text-xs font-bold uppercase tracking-[0.2em] text-[#191C18] dark:text-[#EFF2EB]">
              Quick Insights
            </span>
          </div>
          <div className="space-y-4">
            <div className="flex items-center justify-between gap-8">
              <span className="text-xs text-[#444935] dark:text-[#9EA8CC]">Verification Speed</span>
              <span className="font-mono text-xs font-bold text-[#007431]">2.4m</span>
            </div>
            <div className="flex items-center justify-between gap-8">
              <span className="text-xs text-[#444935] dark:text-[#9EA8CC]">Active Disputes</span>
              <span className="font-mono text-xs font-bold text-[#BA1A1A]">{disputedCount}</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}


