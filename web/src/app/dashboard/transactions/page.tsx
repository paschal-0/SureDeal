import Link from "next/link";
import { redirect } from "next/navigation";
import { Prisma, TransactionStatus, TransactionType } from "@prisma/client";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { hasAdminPermission } from "@/lib/rbac";
import { formatCurrency } from "@/lib/utils";
import { EmptyStateCard } from "@/app/_components/empty-states";
import {
  ArrowDown,
  ArrowUp,
  Banknote,
  Bell,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Download,
  Handshake,
  Home,
  Menu,
  Search,
  Settings,
  Wallet,
} from "lucide-react";

const PAGE_SIZE = 20;

type FlowFilter = "all" | "credit" | "debit" | "refund";

const CREDIT_TYPES: TransactionType[] = [TransactionType.RELEASE, TransactionType.REFUND];
const DEBIT_TYPES: TransactionType[] = [
  TransactionType.FUNDING,
  TransactionType.FEE,
  TransactionType.PAYOUT,
  TransactionType.REVERSAL,
];

const STATUS_FILTERS: Array<{ label: string; value: "ALL" | TransactionStatus }> = [
  { label: "All Statuses", value: "ALL" },
  { label: "Completed", value: TransactionStatus.COMPLETED },
  { label: "Pending", value: TransactionStatus.PENDING },
  { label: "Flagged", value: TransactionStatus.FAILED },
  { label: "Reversed", value: TransactionStatus.REVERSED },
];

function parseDateFilter(value: string | undefined, endOfDay: boolean) {
  if (!value) return undefined;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;

  const parsed = new Date(endOfDay ? `${value}T23:59:59.999Z` : `${value}T00:00:00.000Z`);
  if (Number.isNaN(parsed.getTime())) return null;
  return parsed;
}

function getFlowFilter(flow?: string): FlowFilter {
  if (flow === "credit" || flow === "debit" || flow === "refund") return flow;
  return "all";
}

function buildFilterHref(params: {
  page?: number;
  flow?: FlowFilter;
  type?: TransactionType;
  status?: "ALL" | TransactionStatus;
  from?: string;
  to?: string;
  escrowId?: string;
  q?: string;
}) {
  const query = new URLSearchParams();

  if (params.page && params.page > 1) query.set("page", String(params.page));
  if (params.flow && params.flow !== "all") query.set("flow", params.flow);
  if (params.type) query.set("type", params.type);
  if (params.status && params.status !== "ALL") query.set("status", params.status);
  if (params.from) query.set("from", params.from);
  if (params.to) query.set("to", params.to);
  if (params.escrowId) query.set("escrowId", params.escrowId);
  if (params.q?.trim()) query.set("q", params.q.trim());

  const queryString = query.toString();
  return queryString ? `/dashboard/transactions?${queryString}` : "/dashboard/transactions";
}

function movementInfo(type: TransactionType) {
  if (type === TransactionType.REFUND) {
    return {
      label: "Refund",
      icon: <Wallet className="h-4 w-4" />,
      iconColor: "text-[#006C52]",
      amountColor: "text-[#006C52]",
      signed: "+",
    };
  }
  if (CREDIT_TYPES.includes(type)) {
    return {
      label: "Credit",
      icon: <ArrowDown className="h-4 w-4" />,
      iconColor: "text-[#007431]",
      amountColor: "text-[#007431]",
      signed: "+",
    };
  }
  if (type === TransactionType.PAYOUT) {
    return {
      label: "Payout",
      icon: <Banknote className="h-4 w-4" />,
      iconColor: "text-[#006E2D]",
      amountColor: "text-[#191C18] dark:text-[#EFF2EB]",
      signed: "-",
    };
  }
  return {
    label: "Debit",
    icon: <ArrowUp className="h-4 w-4" />,
    iconColor: "text-[#BA1A1A]",
    amountColor: "text-[#BA1A1A]",
    signed: "-",
  };
}

function statusPill(status: TransactionStatus) {
  if (status === TransactionStatus.COMPLETED) return "bg-[#85FB9A] text-[#007431]";
  if (status === TransactionStatus.PENDING) return "bg-[#E7E9E2] dark:bg-[#171F3D] text-[#444935] dark:text-[#9EA8CC]";
  if (status === TransactionStatus.FAILED) return "bg-[#FFDAD6] text-[#93000A]";
  return "bg-[#FFE8C2] text-[#9A4D00]";
}

function statusLabel(status: TransactionStatus) {
  if (status === TransactionStatus.FAILED) return "Flagged";
  return status;
}

export default async function TransactionsPage({
  searchParams,
}: {
  searchParams: Promise<{
    page?: string;
    flow?: string;
    type?: string;
    status?: string;
    from?: string;
    to?: string;
    escrowId?: string;
    q?: string;
  }>;
}) {
  const session = await auth();
  if (!session?.user?.id) redirect("/session-expired");

  const isAdmin = hasAdminPermission(session.user.role, "TRANSACTION_GLOBAL_READ");
  const params = await searchParams;
  const pageValue = Number.parseInt(params.page || "1", 10);
  const page = Number.isFinite(pageValue) && pageValue > 0 ? pageValue : 1;
  const flowFilter = getFlowFilter(params.flow);
  const q = (params.q || "").trim().slice(0, 80);
  const rawEscrowId = params.escrowId?.trim() || "";

  const typeFilter =
    params.type && Object.values(TransactionType).includes(params.type as TransactionType)
      ? (params.type as TransactionType)
      : undefined;

  const statusFilter =
    params.status && Object.values(TransactionStatus).includes(params.status as TransactionStatus)
      ? (params.status as TransactionStatus)
      : undefined;

  const from = params.from || "";
  const to = params.to || "";
  const fromDate = parseDateFilter(params.from, false);
  const toDate = parseDateFilter(params.to, true);
  const hasInvalidDate =
    (Boolean(params.from) && !fromDate) ||
    (Boolean(params.to) && !toDate) ||
    Boolean(fromDate && toDate && fromDate > toDate);

  const selectedEscrow = rawEscrowId
    ? await db.escrow.findFirst({
        where: {
          id: rawEscrowId,
          ...(isAdmin ? {} : { OR: [{ buyerId: session.user.id }, { sellerId: session.user.id }] }),
        },
        select: { id: true, title: true },
      })
    : null;

  const escrowIdFilter = selectedEscrow?.id;
  const hasInvalidEscrowFilter = Boolean(rawEscrowId && !selectedEscrow);
  const hasActiveFilters =
    flowFilter !== "all" ||
    Boolean(typeFilter) ||
    Boolean(statusFilter) ||
    Boolean(from) ||
    Boolean(to) ||
    Boolean(rawEscrowId) ||
    Boolean(q);

  const flowTypeConstraint: Prisma.TransactionWhereInput =
    flowFilter === "credit"
      ? { type: { in: CREDIT_TYPES } }
      : flowFilter === "debit"
        ? { type: { in: DEBIT_TYPES } }
        : flowFilter === "refund"
          ? { type: TransactionType.REFUND }
          : {};

  const whereClauses: Prisma.TransactionWhereInput[] = [
    isAdmin ? {} : { userId: session.user.id },
    flowTypeConstraint,
    typeFilter ? { type: typeFilter } : {},
    statusFilter ? { status: statusFilter } : {},
    escrowIdFilter ? { escrowId: escrowIdFilter } : {},
    !hasInvalidDate && (fromDate || toDate)
      ? {
          createdAt: {
            ...(fromDate ? { gte: fromDate } : {}),
            ...(toDate ? { lte: toDate } : {}),
          },
        }
      : {},
    q
      ? {
          OR: [
            { reference: { contains: q, mode: "insensitive" } },
            { externalRef: { contains: q, mode: "insensitive" } },
            { description: { contains: q, mode: "insensitive" } },
          ],
        }
      : {},
  ];

  const where: Prisma.TransactionWhereInput = {
    AND: whereClauses,
  };

  const skip = (page - 1) * PAGE_SIZE;

  const [
    transactions,
    total,
    completedCredit,
    completedDebit,
    pendingCount,
    failedCount,
    completedCount,
  ] = await Promise.all([
    db.transaction.findMany({
      where,
      include: {
        escrow: { select: { id: true, title: true } },
        user: { select: { id: true, name: true, email: true } },
      },
      orderBy: { createdAt: "desc" },
      skip,
      take: PAGE_SIZE,
    }),
    db.transaction.count({ where }),
    db.transaction.aggregate({
      where: { ...where, status: TransactionStatus.COMPLETED, type: { in: CREDIT_TYPES } },
      _sum: { amount: true },
    }),
    db.transaction.aggregate({
      where: { ...where, status: TransactionStatus.COMPLETED, type: { in: DEBIT_TYPES } },
      _sum: { amount: true },
    }),
    db.transaction.count({ where: { ...where, status: TransactionStatus.PENDING } }),
    db.transaction.count({ where: { ...where, status: TransactionStatus.FAILED } }),
    db.transaction.count({ where: { ...where, status: TransactionStatus.COMPLETED } }),
  ]);

  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const showCount = transactions.length;
  const credit = completedCredit._sum.amount ?? BigInt(0);
  const debit = completedDebit._sum.amount ?? BigInt(0);
  const netFlow = credit - debit;
  const availableBalance = credit > debit ? credit - debit : BigInt(0);
  const summaryLabel = isAdmin ? "Net Flow (Filtered)" : "Available Balance";
  const summaryValue = isAdmin ? netFlow : availableBalance;
  const summaryNote = isAdmin
    ? "Completed credit minus completed debit for current filters."
    : "Estimated from your completed transactions.";

  const exportHref = buildFilterHref({
    flow: flowFilter,
    ...(typeFilter ? { type: typeFilter } : {}),
    status: statusFilter ?? "ALL",
    ...(hasInvalidDate ? {} : { from, to }),
    ...(escrowIdFilter ? { escrowId: escrowIdFilter } : {}),
    q,
  }).replace("/dashboard/transactions", "/api/transactions/export");

  const pageNumbers = Array.from({ length: Math.min(totalPages, 3) }, (_, idx) => {
    const start = Math.max(1, Math.min(totalPages - 2, page - 1));
    return start + idx;
  }).filter((value, idx, arr) => value >= 1 && value <= totalPages && arr.indexOf(value) === idx);

  return (
    <div className="min-h-screen bg-[#F8FAF3] dark:bg-[#050813] pb-28 text-[#191C18] dark:text-[#EFF2EB] md:pb-0">
      <nav className="sticky top-0 z-50 border-b border-[#C4C9AF] dark:border-[#2A3550]/20 bg-[#F8FAF3] dark:bg-[#050813]/70 backdrop-blur-xl">
        <div className="mx-auto flex w-full max-w-screen-2xl items-center justify-between px-4 py-4 sm:px-6 md:px-8">
          <div className="flex items-center gap-4 sm:gap-8">
            <span className="font-headline text-2xl font-black tracking-tighter sm:text-3xl">SureDeal</span>
            <div className="hidden items-center gap-6 md:flex">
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
                href="/dashboard/transactions"
                className="border-b-2 border-[#C8F542] font-headline text-sm font-semibold tracking-tight text-[#006C52]"
              >
                Transactions
              </Link>
            </div>
          </div>

          <div className="flex items-center gap-3 sm:gap-4">
            <form method="GET" className="hidden items-center rounded-full bg-[#F2F4ED] dark:bg-[#0B1227] px-4 py-2 lg:flex">
              <Search className="h-4 w-4 text-[#747963] dark:text-[#8B97B5]" />
              <input
                type="search"
                name="q"
                defaultValue={q}
                placeholder="Search reference..."
                className="ml-2 border-none bg-transparent text-sm font-medium placeholder:text-[#747963] dark:text-[#8B97B5] focus:ring-0"
              />
              {flowFilter !== "all" ? <input type="hidden" name="flow" value={flowFilter} /> : null}
              {typeFilter ? <input type="hidden" name="type" value={typeFilter} /> : null}
              {statusFilter ? <input type="hidden" name="status" value={statusFilter} /> : null}
              {from ? <input type="hidden" name="from" value={from} /> : null}
              {to ? <input type="hidden" name="to" value={to} /> : null}
              {escrowIdFilter ? <input type="hidden" name="escrowId" value={escrowIdFilter} /> : null}
            </form>
            <Link href="/dashboard/notifications">
              <Bell className="h-5 w-5 text-[#444935] dark:text-[#9EA8CC]" />
            </Link>
            <Link href="/dashboard/settings">
              <Settings className="h-5 w-5 text-[#444935] dark:text-[#9EA8CC]" />
            </Link>
            <Link
              href="/dashboard/settings"
              className="flex h-10 w-10 items-center justify-center rounded-full bg-[#1E2430] text-sm font-bold text-white"
            >
              {(session.user.name?.[0] || "U").toUpperCase()}
            </Link>
          </div>
        </div>
      </nav>

      <main className="mx-auto max-w-screen-2xl px-4 pb-24 pt-8 sm:px-6 md:px-8 md:pt-12">
        <header className="mb-12 flex flex-col gap-6 md:flex-row md:items-end md:justify-between">
          <div className="space-y-2">
            <h1 className="font-headline text-4xl font-black tracking-tighter sm:text-5xl md:text-6xl">
              Transaction History
            </h1>
            <p className="max-w-lg text-[#444935] dark:text-[#9EA8CC]">
              Real-time audit log of your financial movements within the SureDeal ecosystem.
            </p>
          </div>
          <a
            href={exportHref}
            className="inline-flex w-full items-center justify-center gap-2 rounded-full bg-[#C8F542] px-6 py-3 text-sm font-bold text-[#566E00] transition-transform hover:scale-100 active:scale-95 sm:w-auto"
          >
            <Download className="h-4 w-4" />
            Export CSV
          </a>
        </header>

        <section className="grid grid-cols-1 items-start gap-8 md:grid-cols-4">
          <aside className="space-y-8 md:col-span-1">
            <div className="space-y-6 rounded-[32px] bg-[#F2F4ED] dark:bg-[#0B1227] p-6">
              <h3 className="font-headline text-lg font-bold sm:text-xl md:text-2xl">Filter Activity</h3>

              <div className="space-y-4">
                <label className="block text-xs font-bold uppercase tracking-[0.2em] text-[#444935] dark:text-[#9EA8CC]">
                  Transaction Type
                </label>
                <div className="flex flex-wrap gap-2">
                  {(
                    [
                      { label: "All", value: "all" },
                      { label: "Credit", value: "credit" },
                      { label: "Debit", value: "debit" },
                      { label: "Refund", value: "refund" },
                    ] as const
                  ).map((item) => {
                    const active = flowFilter === item.value;
                    return (
                      <Link
                        key={item.value}
                        href={buildFilterHref({
                          flow: item.value,
                          ...(typeFilter ? { type: typeFilter } : {}),
                          status: statusFilter ?? "ALL",
                          ...(hasInvalidDate ? {} : { from, to }),
                          ...(escrowIdFilter ? { escrowId: escrowIdFilter } : {}),
                          q,
                        })}
                        className={`rounded-full px-4 py-2 text-xs font-bold transition-colors ${
                          active
                            ? "bg-[#C8F542] text-[#566E00]"
                            : "bg-white dark:bg-[#111A42] text-[#191C18] dark:text-[#EFF2EB] hover:bg-[#FFFFFF]"
                        }`}
                      >
                        {item.label}
                      </Link>
                    );
                  })}
                </div>
              </div>

              <form method="GET" className="space-y-4">
                <div className="space-y-4">
                  <label className="block text-xs font-bold uppercase tracking-[0.2em] text-[#444935] dark:text-[#9EA8CC]">
                    Status
                  </label>
                  <div className="relative">
                    <select
                      name="status"
                      defaultValue={statusFilter || "ALL"}
                      className="w-full appearance-none rounded-2xl border-none bg-white dark:bg-[#111A42] px-4 py-3 text-sm font-medium focus:ring-2 focus:ring-[#C8F542]"
                    >
                      {STATUS_FILTERS.map((statusOption) => (
                        <option key={statusOption.value} value={statusOption.value}>
                          {statusOption.label}
                        </option>
                      ))}
                    </select>
                    <ChevronDown className="pointer-events-none absolute right-4 top-1/2 h-4 w-4 -translate-y-1/2 text-[#747963] dark:text-[#8B97B5]" />
                  </div>
                </div>

                <div className="space-y-4">
                  <label className="block text-xs font-bold uppercase tracking-[0.2em] text-[#444935] dark:text-[#9EA8CC]">
                    Date Range
                  </label>
                  <div className="space-y-2">
                    <input
                      type="date"
                      name="from"
                      defaultValue={from}
                      className="w-full rounded-2xl border-none bg-white dark:bg-[#111A42] px-4 py-3 text-sm focus:ring-2 focus:ring-[#C8F542]"
                    />
                    <div className="text-center text-xs text-[#747963] dark:text-[#8B97B5]/50">to</div>
                    <input
                      type="date"
                      name="to"
                      defaultValue={to}
                      className="w-full rounded-2xl border-none bg-white dark:bg-[#111A42] px-4 py-3 text-sm focus:ring-2 focus:ring-[#C8F542]"
                    />
                  </div>
                </div>

                {flowFilter !== "all" ? <input type="hidden" name="flow" value={flowFilter} /> : null}
                {typeFilter ? <input type="hidden" name="type" value={typeFilter} /> : null}
                {escrowIdFilter ? <input type="hidden" name="escrowId" value={escrowIdFilter} /> : null}
                {q ? <input type="hidden" name="q" value={q} /> : null}

                <button
                  type="submit"
                  className="w-full rounded-full border-2 border-[#006C52]/10 py-3 text-sm font-bold text-[#006C52] transition-colors hover:bg-[#006C52]/5"
                >
                  Apply Filters
                </button>
              </form>

              <Link
                href="/dashboard/transactions"
                className="block w-full rounded-full border-2 border-[#006C52]/10 py-3 text-center text-sm font-bold text-[#006C52] transition-colors hover:bg-[#006C52]/5"
              >
                Reset All Filters
              </Link>

              {(hasInvalidDate || hasInvalidEscrowFilter) && (
                <p className="rounded-xl border border-[#BA1A1A]/20 bg-[#FFDAD6] p-3 text-xs text-[#93000A]">
                  One or more filters are invalid. Reset filters to continue.
                </p>
              )}

              {typeFilter ? (
                <p className="text-xs text-[#747963] dark:text-[#8B97B5]">
                  Advanced type filter active: <span className="font-bold">{typeFilter}</span>
                </p>
              ) : null}
            </div>

            <div className="relative overflow-hidden rounded-[32px] bg-gradient-to-br from-[#C8F542] to-[#E7F9A2] p-6">
              <div className="pointer-events-none absolute right-4 top-4 opacity-15">
                <Wallet className="h-16 w-16" />
              </div>
              <div className="relative z-10">
                <p className="font-label text-xs font-bold uppercase tracking-[0.2em] text-[#566E00]/75">
                  {summaryLabel}
                </p>
                <h4 className="mt-1 font-mono text-3xl font-bold text-[#566E00] sm:text-4xl md:text-5xl">
                  {formatCurrency(summaryValue)}
                </h4>
                <p className="mt-1 text-[11px] font-medium text-[#566E00]/80">{summaryNote}</p>
                <div className="mt-4 space-y-1.5 text-xs font-semibold text-[#566E00]/85">
                  <p>Credit: {formatCurrency(credit)}</p>
                  <p>Debit: {formatCurrency(debit)}</p>
                </div>
              </div>
            </div>
          </aside>

          <div className="md:col-span-3">
            {transactions.length === 0 ? (
              <EmptyStateCard
                variant="no-results"
                title="No records found"
                description="We couldn&apos;t find any transactions for the selected criteria. Try adjusting your filters or selecting a different date range."
                primaryAction={{
                  label: hasActiveFilters ? "Clear Filters" : "Refresh",
                  href: "/dashboard/transactions",
                }}
                secondaryAction={{
                  label: "View Documentation",
                  href: "/dashboard/settings",
                }}
                helperText="Institutional records prior to 2022 are archived in the"
                helperLink={{ label: "Legacy Vault.", href: "/dashboard/escrows" }}
              />
            ) : (
              <div className="overflow-hidden rounded-[32px] bg-white dark:bg-[#111A42] shadow-[0_10px_40px_rgba(25,28,24,0.03)]">
                <div className="space-y-3 p-4 md:hidden">
                  {transactions.map((transaction) => {
                    const move = movementInfo(transaction.type);
                    const date = new Intl.DateTimeFormat("en-US", {
                      month: "short",
                      day: "numeric",
                      year: "numeric",
                    }).format(transaction.createdAt);
                    const time = new Intl.DateTimeFormat("en-US", {
                      hour: "2-digit",
                      minute: "2-digit",
                      hour12: false,
                    }).format(transaction.createdAt);

                    return (
                      <div key={transaction.id} className="rounded-2xl border border-[#E7E9E2] px-4 py-4 dark:border-[#2A3550]/30">
                        <div className="flex items-start justify-between gap-3">
                          <div className="flex items-center gap-2">
                            <span className={move.iconColor}>{move.icon}</span>
                            <span className="text-xs font-bold text-[#191C18] dark:text-[#EFF2EB]">{move.label}</span>
                          </div>
                          <span
                            className={`rounded-full px-2.5 py-1 text-[10px] font-black uppercase tracking-tighter ${statusPill(
                              transaction.status
                            )}`}
                          >
                            {statusLabel(transaction.status)}
                          </span>
                        </div>
                        <p className="mt-2 text-sm font-medium text-[#444935] dark:text-[#9EA8CC]">
                          {transaction.description || transaction.reference}
                        </p>
                        <div className="mt-3 flex items-center justify-between">
                          <div>
                            <p className="text-sm font-semibold">{date}</p>
                            <p className="text-[10px] uppercase text-[#747963] dark:text-[#8B97B5]/70">{time}</p>
                          </div>
                          <span className={`font-mono text-base font-bold ${move.amountColor}`}>
                            {move.signed}
                            {formatCurrency(transaction.amount, transaction.currency).replace(/^[^\d-+]+/, "â‚¦")}
                          </span>
                        </div>
                        <div className="mt-2 text-right">
                          {transaction.escrow ? (
                            <Link
                              href={`/dashboard/escrows/${transaction.escrow.id}`}
                              className="font-mono text-[10px] text-[#747963] dark:text-[#8B97B5]/70 hover:text-[#191C18] dark:text-[#EFF2EB]"
                            >
                              #{transaction.escrow.id.slice(0, 10).toUpperCase()}
                            </Link>
                          ) : null}
                        </div>
                      </div>
                    );
                  })}
                </div>

                <div className="hidden overflow-x-auto md:block">
                  <table className="w-full border-collapse">
                    <thead>
                      <tr className="sticky top-0 bg-[#F2F4ED] dark:bg-[#0B1227]/50 backdrop-blur-md">
                        <th className="px-6 py-5 text-left font-label text-xs font-bold uppercase tracking-[0.2em] text-[#444935] dark:text-[#9EA8CC]">
                          Date
                        </th>
                        <th className="px-6 py-5 text-left font-label text-xs font-bold uppercase tracking-[0.2em] text-[#444935] dark:text-[#9EA8CC]">
                          Type
                        </th>
                        <th className="px-6 py-5 text-left font-label text-xs font-bold uppercase tracking-[0.2em] text-[#444935] dark:text-[#9EA8CC]">
                          Reference
                        </th>
                        <th className="px-6 py-5 text-left font-label text-xs font-bold uppercase tracking-[0.2em] text-[#444935] dark:text-[#9EA8CC]">
                          Amount
                        </th>
                        <th className="px-6 py-5 text-left font-label text-xs font-bold uppercase tracking-[0.2em] text-[#444935] dark:text-[#9EA8CC]">
                          Status
                        </th>
                        <th className="px-6 py-5 text-right font-label text-xs font-bold uppercase tracking-[0.2em] text-[#444935] dark:text-[#9EA8CC]">
                          Escrow ID
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#C4C9AF]/20">
                      {transactions.map((transaction) => {
                        const move = movementInfo(transaction.type);
                        const date = new Intl.DateTimeFormat("en-US", {
                          month: "short",
                          day: "numeric",
                          year: "numeric",
                        }).format(transaction.createdAt);
                        const time = new Intl.DateTimeFormat("en-US", {
                          hour: "2-digit",
                          minute: "2-digit",
                          hour12: false,
                        }).format(transaction.createdAt);

                        return (
                          <tr
                            key={transaction.id}
                            className="group cursor-pointer transition-colors hover:bg-[#F2F4ED] dark:bg-[#0B1227]/30"
                          >
                            <td className="px-6 py-5">
                              <div className="flex flex-col">
                                <span className="text-3xl font-bold text-[#191C18] dark:text-[#EFF2EB] md:text-sm">{date}</span>
                                <span className="text-[10px] uppercase text-[#747963] dark:text-[#8B97B5]/70">{time}</span>
                              </div>
                            </td>
                            <td className="px-6 py-5">
                              <div className="flex items-center gap-2">
                                <span className={move.iconColor}>{move.icon}</span>
                                <span className="text-xs font-bold text-[#191C18] dark:text-[#EFF2EB]">{move.label}</span>
                              </div>
                            </td>
                            <td className="px-6 py-5">
                              <span className="text-sm font-medium text-[#444935] dark:text-[#9EA8CC] group-hover:text-[#191C18] dark:text-[#EFF2EB]">
                                {transaction.description || transaction.reference}
                              </span>
                            </td>
                            <td className="px-6 py-5">
                              <span className={`font-mono text-sm font-bold ${move.amountColor}`}>
                                {move.signed}
                                {formatCurrency(transaction.amount, transaction.currency).replace(/^[^\d-+]+/, "₦")}
                              </span>
                            </td>
                            <td className="px-6 py-5">
                              <span
                                className={`rounded-full px-3 py-1 text-[10px] font-black uppercase tracking-tighter ${statusPill(
                                  transaction.status
                                )}`}
                              >
                                {statusLabel(transaction.status)}
                              </span>
                            </td>
                            <td className="px-6 py-5 text-right">
                              {transaction.escrow ? (
                                <Link
                                  href={`/dashboard/escrows/${transaction.escrow.id}`}
                                  className="font-mono text-xs text-[#747963] dark:text-[#8B97B5]/70 hover:text-[#191C18] dark:text-[#EFF2EB]"
                                >
                                  #{transaction.escrow.id.slice(0, 10).toUpperCase()}
                                </Link>
                              ) : (
                                <span className="font-mono text-xs text-[#747963] dark:text-[#8B97B5]/50">-</span>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>

                <div className="flex flex-col items-start justify-between gap-4 border-t border-[#C4C9AF] dark:border-[#2A3550]/20 bg-[#F2F4ED] dark:bg-[#0B1227]/20 px-4 py-4 sm:px-6 sm:py-6 md:flex-row md:items-center">
                  <span className="text-xs font-medium text-[#747963] dark:text-[#8B97B5]">
                    Showing {showCount} of {total} transactions
                  </span>
                  <div className="flex items-center gap-2">
                    {page > 1 ? (
                      <Link
                        href={buildFilterHref({
                          page: page - 1,
                          flow: flowFilter,
                          ...(typeFilter ? { type: typeFilter } : {}),
                          status: statusFilter ?? "ALL",
                          ...(hasInvalidDate ? {} : { from, to }),
                          ...(escrowIdFilter ? { escrowId: escrowIdFilter } : {}),
                          q,
                        })}
                        className="rounded-full p-2 transition-colors hover:bg-[#E7E9E2] dark:bg-[#171F3D]"
                      >
                        <ChevronLeft className="h-5 w-5" />
                      </Link>
                    ) : (
                      <span className="rounded-full p-2 text-[#A6AA9A]">
                        <ChevronLeft className="h-5 w-5" />
                      </span>
                    )}

                    {pageNumbers.map((pageNum) => (
                      <Link
                        key={pageNum}
                        href={buildFilterHref({
                          page: pageNum,
                          flow: flowFilter,
                          ...(typeFilter ? { type: typeFilter } : {}),
                          status: statusFilter ?? "ALL",
                          ...(hasInvalidDate ? {} : { from, to }),
                          ...(escrowIdFilter ? { escrowId: escrowIdFilter } : {}),
                          q,
                        })}
                        className={`rounded-md px-3 py-1 text-xs font-bold ${
                          pageNum === page ? "bg-[#C8F542] text-[#566E00]" : "hover:bg-[#E7E9E2] dark:bg-[#171F3D]"
                        }`}
                      >
                        {pageNum}
                      </Link>
                    ))}

                    {page < totalPages ? (
                      <Link
                        href={buildFilterHref({
                          page: page + 1,
                          flow: flowFilter,
                          ...(typeFilter ? { type: typeFilter } : {}),
                          status: statusFilter ?? "ALL",
                          ...(hasInvalidDate ? {} : { from, to }),
                          ...(escrowIdFilter ? { escrowId: escrowIdFilter } : {}),
                          q,
                        })}
                        className="rounded-full p-2 transition-colors hover:bg-[#E7E9E2] dark:bg-[#171F3D]"
                      >
                        <ChevronRight className="h-5 w-5" />
                      </Link>
                    ) : (
                      <span className="rounded-full p-2 text-[#A6AA9A]">
                        <ChevronRight className="h-5 w-5" />
                      </span>
                    )}
                  </div>
                </div>
              </div>
            )}

            {(escrowIdFilter || hasInvalidEscrowFilter || pendingCount > 0 || failedCount > 0 || completedCount === 0) && (
              <div className="mt-4 text-xs text-[#747963] dark:text-[#8B97B5]">
                {escrowIdFilter ? (
                  <span>
                    Escrow filter active:{" "}
                    <Link href={`/dashboard/escrows/${escrowIdFilter}`} className="font-semibold text-[#006C52]">
                      {selectedEscrow?.title || escrowIdFilter}
                    </Link>
                    .{" "}
                  </span>
                ) : null}
                {hasInvalidEscrowFilter ? <span>Escrow filter is invalid. </span> : null}
                {pendingCount > 0 ? <span>Pending: {pendingCount}. </span> : null}
                {failedCount > 0 ? <span>Flagged: {failedCount}. </span> : null}
                {completedCount === 0 ? <span>No completed transactions in current view.</span> : null}
              </div>
            )}
          </div>
        </section>
      </main>

      <div className="md:hidden">
        <nav className="fixed bottom-0 left-0 z-50 flex w-full items-center justify-around rounded-t-[32px] border-t border-[#C4C9AF] dark:border-[#2A3550]/20 bg-white dark:bg-[#111A42]/80 px-4 pb-8 pt-4 shadow-[0_-10px_40px_rgba(25,28,24,0.05)] backdrop-blur-2xl">
          <Link
            href="/dashboard"
            className="flex flex-col items-center justify-center text-[#191C18] dark:text-[#EFF2EB]/40 transition-transform active:scale-90"
          >
            <Home className="h-5 w-5" />
            <span className="mt-1 text-[10px] font-bold uppercase tracking-widest">Home</span>
          </Link>
          <Link
            href="/dashboard/escrows"
            className="-mt-6 flex h-14 w-14 flex-col items-center justify-center rounded-full bg-[#C8F542] text-[#191C18] dark:text-[#EFF2EB] shadow-lg shadow-[#C8F542]/40 transition-transform active:scale-90"
          >
            <Handshake className="h-5 w-5" />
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
      </div>
    </div>
  );
}


