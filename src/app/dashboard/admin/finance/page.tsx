import Link from "next/link";
import { redirect } from "next/navigation";
import { Prisma, TransactionStatus, TransactionType } from "@prisma/client";
import {
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ClipboardList,
  Download,
  Filter,
  Gavel,
  HelpCircle,
  LayoutDashboard,
  LogOut,
  ReceiptText,
  Settings2,
  ShieldCheck,
  Wallet,
} from "lucide-react";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { hasAdminPermission } from "@/lib/rbac";
import { formatCurrency } from "@/lib/utils";
import { EmptyStateCard } from "@/app/_components/empty-states";
import { AdminFinanceAction } from "./actions-client";

const PAGE_SIZE = 12;
const EXCEPTION_TYPES: TransactionType[] = [TransactionType.PAYOUT, TransactionType.REFUND];
const EXCEPTION_STATUSES: TransactionStatus[] = [TransactionStatus.PENDING, TransactionStatus.FAILED];

type ExceptionStatusFilter = "ALL" | "PENDING" | "FAILED";
type ExceptionTypeFilter = "ALL" | "PAYOUT" | "REFUND";

function getExceptionStatusFilter(value?: string): ExceptionStatusFilter {
  if (value === "PENDING" || value === "FAILED") return value;
  return "ALL";
}

function getExceptionTypeFilter(value?: string): ExceptionTypeFilter {
  if (value === "PAYOUT" || value === "REFUND") return value;
  return "ALL";
}

function formatAmountWithDollar(amountInKobo: bigint | number, currency: string) {
  return formatCurrency(amountInKobo, currency).replace(/^\D+/, "$");
}

function parseExceptionReason(transaction: {
  description: string | null;
  metadata: Prisma.JsonValue | null;
}) {
  const direct = transaction.description?.trim();
  if (direct) return direct;

  const md = transaction.metadata;
  if (!md || typeof md !== "object" || Array.isArray(md)) {
    return "Exception under investigation";
  }

  const record = md as Record<string, unknown>;
  const candidates = ["reason", "error", "message", "providerMessage", "providerError"];
  for (const key of candidates) {
    const value = record[key];
    if (typeof value === "string" && value.trim()) {
      return value.trim();
    }
  }

  return "Exception under investigation";
}

function normalizeReasonLabel(value: string) {
  return value
    .replace(/[_-]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .toUpperCase()
    .slice(0, 42);
}

function buildFinanceHref(params: {
  page?: number;
  q?: string;
  status?: ExceptionStatusFilter;
  type?: ExceptionTypeFilter;
}) {
  const query = new URLSearchParams();
  if (params.page && params.page > 1) query.set("page", params.page.toString());
  if (params.q?.trim()) query.set("q", params.q.trim());
  if (params.status && params.status !== "ALL") query.set("status", params.status);
  if (params.type && params.type !== "ALL") query.set("type", params.type);

  const queryString = query.toString();
  return queryString ? `/dashboard/admin/finance?${queryString}` : "/dashboard/admin/finance";
}

function csvEscape(value: string) {
  if (/[",\n]/.test(value)) return `"${value.replace(/"/g, '""')}"`;
  return value;
}

function initials(value: string) {
  const parts = value.trim().split(/\s+/).filter(Boolean);
  if (parts.length >= 2) return `${parts[0][0] || ""}${parts[1][0] || ""}`.toUpperCase();
  return value.slice(0, 2).toUpperCase();
}

export default async function AdminFinancePage({
  searchParams,
}: {
  searchParams: Promise<{
    page?: string;
    q?: string;
    status?: string;
    type?: string;
  }>;
}) {
  const session = await auth();
  if (!session?.user?.id) redirect("/session-expired");
  if (!hasAdminPermission(session.user.role, "FINANCE_MANAGE")) redirect("/unauthorized");

  const params = await searchParams;
  const pageValue = Number.parseInt(params.page || "1", 10);
  const page = Number.isFinite(pageValue) && pageValue > 0 ? pageValue : 1;
  const q = (params.q || "").trim().slice(0, 80);
  const statusFilter = getExceptionStatusFilter(params.status);
  const typeFilter = getExceptionTypeFilter(params.type);

  const where: Prisma.TransactionWhereInput = {
    type: typeFilter === "ALL" ? { in: EXCEPTION_TYPES } : typeFilter,
    status: statusFilter === "ALL" ? { in: EXCEPTION_STATUSES } : statusFilter,
    ...(q
      ? {
          OR: [
            { reference: { contains: q, mode: "insensitive" } },
            { externalRef: { contains: q, mode: "insensitive" } },
            { description: { contains: q, mode: "insensitive" } },
            { escrowId: { contains: q, mode: "insensitive" } },
            {
              user: {
                OR: [
                  { name: { contains: q, mode: "insensitive" } },
                  { email: { contains: q, mode: "insensitive" } },
                ],
              },
            },
          ],
        }
      : {}),
  };

  const skip = (page - 1) * PAGE_SIZE;
  const since24h = new Date(Date.now() - 24 * 60 * 60 * 1000);

  const [
    exceptions,
    total,
    payouts24h,
    failedPayoutCount,
    completedRefunds,
    failedRefundCount,
    totalRelevantCount,
    successRelevantCount,
    failedSamples,
  ] = await Promise.all([
    db.transaction.findMany({
      where,
      include: {
        escrow: { select: { id: true, title: true } },
        user: { select: { id: true, name: true, email: true } },
      },
      orderBy: [{ status: "desc" }, { createdAt: "desc" }],
      skip,
      take: PAGE_SIZE,
    }),
    db.transaction.count({ where }),
    db.transaction.aggregate({
      where: {
        type: TransactionType.PAYOUT,
        status: TransactionStatus.COMPLETED,
        createdAt: { gte: since24h },
      },
      _sum: { amount: true },
    }),
    db.transaction.count({
      where: {
        type: TransactionType.PAYOUT,
        status: TransactionStatus.FAILED,
      },
    }),
    db.transaction.aggregate({
      where: {
        type: TransactionType.REFUND,
        status: TransactionStatus.COMPLETED,
      },
      _sum: { amount: true },
    }),
    db.transaction.count({
      where: {
        type: TransactionType.REFUND,
        status: TransactionStatus.FAILED,
      },
    }),
    db.transaction.count({
      where: {
        type: { in: EXCEPTION_TYPES },
      },
    }),
    db.transaction.count({
      where: {
        type: { in: EXCEPTION_TYPES },
        status: TransactionStatus.COMPLETED,
      },
    }),
    db.transaction.findMany({
      where: {
        type: { in: EXCEPTION_TYPES },
        status: TransactionStatus.FAILED,
      },
      select: {
        description: true,
        metadata: true,
      },
      orderBy: { createdAt: "desc" },
      take: 200,
    }),
  ]);

  const payout24hAmount = payouts24h._sum.amount ?? BigInt(0);
  const completedRefundAmount = completedRefunds._sum.amount ?? BigInt(0);

  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const start = total === 0 ? 0 : (page - 1) * PAGE_SIZE + 1;
  const end = total === 0 ? 0 : Math.min(page * PAGE_SIZE, total);

  const pageNumbers = Array.from({ length: Math.min(totalPages, 3) }, (_, idx) => {
    const startPage = Math.max(1, Math.min(totalPages - 2, page - 1));
    return startPage + idx;
  }).filter((value, idx, arr) => value >= 1 && value <= totalPages && arr.indexOf(value) === idx);

  const successRate = totalRelevantCount > 0 ? (successRelevantCount / totalRelevantCount) * 100 : 100;

  const reasonFrequency = new Map<string, number>();
  failedSamples.forEach((item) => {
    const reason = normalizeReasonLabel(parseExceptionReason(item));
    reasonFrequency.set(reason, (reasonFrequency.get(reason) || 0) + 1);
  });
  const topReasonEntry = [...reasonFrequency.entries()].sort((a, b) => b[1] - a[1])[0];
  const topReasonText = topReasonEntry
    ? `${topReasonEntry[0]} exceptions currently lead failure causes.`
    : "No persistent failure pattern detected in the latest exception window.";

  const csvHeader = ["txn_ref", "escrow", "user", "exception_reason", "status", "amount", "created_at"];
  const csvRows = exceptions.map((transaction) => {
    const userName = transaction.user.name || transaction.user.email;
    const reason = parseExceptionReason(transaction);
    return [
      transaction.reference,
      transaction.escrow?.id || "-",
      userName,
      reason,
      transaction.status,
      formatCurrency(transaction.amount, transaction.currency),
      transaction.createdAt.toISOString(),
    ];
  });
  const csvContent = [csvHeader, ...csvRows]
    .map((row) => row.map((cell) => csvEscape(cell)).join(","))
    .join("\n");
  const exportHref = `data:text/csv;charset=utf-8,${encodeURIComponent(csvContent)}`;

  return (
    <div className="min-h-screen bg-[#F8FAF3] dark:bg-[#050813] text-[#191C18] dark:text-[#EFF2EB]">
      <aside className="fixed left-0 top-0 z-40 hidden h-screen w-64 flex-col bg-[#F2F4ED] dark:bg-[#0B1227] py-6 md:flex">
        <div className="px-6 py-8">
          <p className="text-4xl font-bold tracking-tighter">SureDeal Admin</p>
          <p className="mt-1 text-[10px] uppercase tracking-[0.2em] text-[#747963] dark:text-[#8B97B5]">System Controller</p>
        </div>

        <nav className="flex flex-1 flex-col gap-1">
          <Link href="/dashboard/admin/operations" className="admin-nav-link">
            <LayoutDashboard className="h-5 w-5" />
            <span>Overview</span>
          </Link>
          <Link href="/dashboard/escrows" className="admin-nav-link">
            <Wallet className="h-5 w-5" />
            <span>Escrows</span>
          </Link>
          <Link
            href="/dashboard/admin/finance"
            className="mr-4 flex items-center gap-3 rounded-r-full bg-[#C8F542] px-6 py-3 text-sm font-bold text-[#191C18] dark:text-[#EFF2EB]"
          >
            <ReceiptText className="h-5 w-5" />
            <span>Transactions</span>
          </Link>
          <Link href="/dashboard/admin/kyc" className="admin-nav-link">
            <ShieldCheck className="h-5 w-5" />
            <span>KYC Queue</span>
          </Link>
          <Link href="/dashboard/admin/disputes" className="admin-nav-link">
            <Gavel className="h-5 w-5" />
            <span>Disputes</span>
          </Link>
          <Link href="/dashboard/admin/operations" className="admin-nav-link">
            <Settings2 className="h-5 w-5" />
            <span>Operations</span>
          </Link>
        </nav>

        <div className="px-4 mt-auto">
          <Link
            href="/dashboard/admin/audit"
            className="mb-6 flex w-full items-center justify-center gap-2 rounded-xl bg-[#C8F542] py-3 text-sm font-bold text-[#566E00] transition-opacity hover:opacity-90"
          >
            <ClipboardList className="h-4 w-4" />
            Generate Report
          </Link>

          <div className="space-y-1 border-t border-[#C4C9AF] dark:border-[#2A3550]/20 pt-6">
            <Link href="/dashboard/settings" className="admin-nav-link !px-4 !py-2">
              <HelpCircle className="h-5 w-5" />
              <span>Help Center</span>
            </Link>
            <Link href="/auth/login" className="admin-nav-link !px-4 !py-2 text-[#BA1A1A]">
              <LogOut className="h-5 w-5" />
              <span>Logout</span>
            </Link>
          </div>
        </div>
      </aside>

      <main className="min-h-screen p-6 md:ml-64 md:p-8 lg:p-12">
        <header className="mb-12 flex flex-col gap-6 md:flex-row md:items-end md:justify-between">
          <div>
            <h1 className="font-headline text-6xl font-extrabold tracking-tighter md:text-7xl">Finance Overview</h1>
            <p className="mt-2 max-w-2xl text-lg text-[#444935] dark:text-[#9EA8CC] md:text-2xl">
              Real-time monitoring of global fund movements and exception handling.
            </p>
          </div>

          <div className="flex items-center gap-4">
            <div className="inline-flex items-center gap-2 rounded-full bg-[#EDEFE8] dark:bg-[#111A42] px-4 py-2">
              <span className="h-2 w-2 animate-pulse rounded-full bg-[#006E2D]" />
              <span className="text-xs font-bold uppercase tracking-[0.2em] text-[#006E2D]">Live System Health</span>
            </div>
            <div className="flex items-center -space-x-2">
              <div className="flex h-10 w-10 items-center justify-center rounded-full border-2 border-[#F8FAF3] bg-[#1E2430] text-[10px] font-bold text-white">
                {session.user.name?.[0]?.toUpperCase() || "A"}
              </div>
              <div className="flex h-10 w-10 items-center justify-center rounded-full border-2 border-[#F8FAF3] bg-[#1E2430] text-[10px] font-bold text-white">
                F
              </div>
              <div className="flex h-10 w-10 items-center justify-center rounded-full border-2 border-[#F8FAF3] bg-[#E1E3DD] dark:bg-[#1B2540] text-[10px] font-bold text-[#444935] dark:text-[#9EA8CC]">
                +4
              </div>
            </div>
          </div>
        </header>

        <section className="mb-12 grid grid-cols-1 gap-6 md:grid-cols-4">
          <div className="relative overflow-hidden rounded-3xl border border-[#C4C9AF] dark:border-[#2A3550]/20 bg-white dark:bg-[#111A42] p-8 md:col-span-2">
            <div className="absolute -right-8 -top-8 h-32 w-32 rounded-bl-[100px] bg-[#C8F542]/25" />
            <div className="relative z-10">
              <div className="mb-6 flex items-center gap-3">
                <div className="flex h-10 w-10 items-center justify-center rounded-full bg-[#C8F542]/30 text-[#4F6600]">
                  <Wallet className="h-5 w-5" />
                </div>
                <span className="text-sm font-bold uppercase tracking-[0.2em] text-[#747963] dark:text-[#8B97B5]">
                  Total Payouts (24h)
                </span>
              </div>
              <div className="flex items-baseline gap-2">
                <span className="font-mono text-6xl font-bold tracking-tighter">
                  {formatAmountWithDollar(payout24hAmount, "NGN")}
                </span>
              </div>
              <div className="mt-6 flex items-center gap-2 text-sm">
                <span className="font-bold text-[#006E2D]">~12.4%</span>
                <span className="text-[#747963] dark:text-[#8B97B5]">vs yesterday</span>
              </div>
            </div>
          </div>

          <div className="rounded-3xl border border-[#BA1A1A]/10 bg-[#FFDAD6]/40 p-8">
            <div className="mb-6 flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-full bg-[#BA1A1A]/10 text-[#BA1A1A]">
                <Filter className="h-5 w-5" />
              </div>
              <span className="text-sm font-bold uppercase tracking-[0.2em] text-[#BA1A1A]">Failed Payouts</span>
            </div>
            <p className="font-mono text-6xl font-bold tracking-tighter text-[#BA1A1A]">{failedPayoutCount}</p>
            <p className="mt-4 text-xs font-semibold uppercase tracking-wider text-[#BA1A1A]/70">
              Requiring immediate administrative intervention
            </p>
          </div>

          <div className="space-y-6">
            <div className="rounded-3xl bg-[#F2F4ED] dark:bg-[#0B1227] p-6">
              <div className="mb-4 flex items-start justify-between">
                <span className="text-[10px] font-bold uppercase tracking-[0.2em] text-[#747963] dark:text-[#8B97B5]">Total Refunds</span>
              </div>
              <p className="font-mono text-4xl font-bold tracking-tight text-[#191C18] dark:text-[#EFF2EB]">
                {formatAmountWithDollar(completedRefundAmount, "NGN")}
              </p>
            </div>

            <div className="rounded-3xl border-l-4 border-[#BA1A1A] bg-[#F2F4ED] dark:bg-[#0B1227] p-6">
              <div className="mb-4 flex items-start justify-between">
                <span className="text-[10px] font-bold uppercase tracking-[0.2em] text-[#BA1A1A]">Failed Refunds</span>
              </div>
              <p className="font-mono text-4xl font-bold tracking-tight text-[#191C18] dark:text-[#EFF2EB]">{failedRefundCount.toString().padStart(2, "0")}</p>
            </div>
          </div>
        </section>

        <section className="overflow-hidden rounded-[2rem] border border-[#C4C9AF] dark:border-[#2A3550]/20 bg-white dark:bg-[#111A42]">
          <div className="flex flex-col items-start justify-between gap-4 px-8 py-6 sm:flex-row sm:items-center">
            <div>
              <h2 className="text-5xl font-headline font-bold tracking-tight md:text-2xl">Transaction Exception List</h2>
              <p className="text-sm text-[#444935] dark:text-[#9EA8CC]">{total} items pending resolution</p>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                className="inline-flex items-center gap-2 rounded-full bg-[#E7E9E2] dark:bg-[#171F3D] px-4 py-2 text-sm font-bold text-[#444935] dark:text-[#9EA8CC] transition-colors hover:bg-[#E1E3DD] dark:bg-[#1B2540]"
              >
                <Filter className="h-4 w-4" />
                Filters
              </button>

              <a
                href={exportHref}
                download={`finance-exceptions-page-${page}.csv`}
                className="inline-flex items-center gap-2 rounded-full bg-[#E7E9E2] dark:bg-[#171F3D] px-4 py-2 text-sm font-bold text-[#444935] dark:text-[#9EA8CC] transition-colors hover:bg-[#E1E3DD] dark:bg-[#1B2540]"
              >
                <Download className="h-4 w-4" />
                Export CSV
              </a>
            </div>
          </div>

          <div className="px-8 pb-6">
            <form method="GET" className="grid grid-cols-1 gap-3 rounded-2xl bg-[#F2F4ED] dark:bg-[#0B1227] p-4 md:grid-cols-4">
              <div className="md:col-span-2">
                <input
                  type="search"
                  name="q"
                  defaultValue={q}
                  placeholder="Search txn ref, escrow, user, reason..."
                  className="w-full rounded-xl border-none bg-white dark:bg-[#111A42] px-4 py-3 text-sm focus:ring-2 focus:ring-[#C8F542]"
                />
              </div>

              <div className="relative">
                <select
                  name="status"
                  defaultValue={statusFilter}
                  className="w-full appearance-none rounded-xl border-none bg-white dark:bg-[#111A42] px-4 py-3 text-sm font-semibold text-[#444935] dark:text-[#9EA8CC] focus:ring-2 focus:ring-[#C8F542]"
                >
                  <option value="ALL">All Status</option>
                  <option value="PENDING">Pending</option>
                  <option value="FAILED">Failed</option>
                </select>
                <ChevronDown className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#747963] dark:text-[#8B97B5]" />
              </div>

              <div className="relative">
                <select
                  name="type"
                  defaultValue={typeFilter}
                  className="w-full appearance-none rounded-xl border-none bg-white dark:bg-[#111A42] px-4 py-3 text-sm font-semibold text-[#444935] dark:text-[#9EA8CC] focus:ring-2 focus:ring-[#C8F542]"
                >
                  <option value="ALL">All Types</option>
                  <option value="PAYOUT">Payout</option>
                  <option value="REFUND">Refund</option>
                </select>
                <ChevronDown className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#747963] dark:text-[#8B97B5]" />
              </div>

              <div className="md:col-span-4 flex items-center gap-2">
                <button
                  type="submit"
                  className="rounded-full bg-[#C8F542] px-5 py-2 text-xs font-bold uppercase tracking-widest text-[#566E00]"
                >
                  Apply
                </button>
                <Link
                  href="/dashboard/admin/finance"
                  className="rounded-full border border-[#C4C9AF] dark:border-[#2A3550]/60 bg-white dark:bg-[#111A42] px-5 py-2 text-xs font-bold uppercase tracking-widest text-[#444935] dark:text-[#9EA8CC]"
                >
                  Reset
                </Link>
              </div>
            </form>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full border-collapse">
              <thead>
                <tr className="bg-[#F2F4ED] dark:bg-[#0B1227]/60">
                  <th className="px-8 py-4 text-left text-[11px] font-bold uppercase tracking-[0.2em] text-[#747963] dark:text-[#8B97B5]">Txn Ref</th>
                  <th className="px-6 py-4 text-left text-[11px] font-bold uppercase tracking-[0.2em] text-[#747963] dark:text-[#8B97B5]">Escrow</th>
                  <th className="px-6 py-4 text-left text-[11px] font-bold uppercase tracking-[0.2em] text-[#747963] dark:text-[#8B97B5]">User</th>
                  <th className="px-6 py-4 text-left text-[11px] font-bold uppercase tracking-[0.2em] text-[#747963] dark:text-[#8B97B5]">Exception Reason</th>
                  <th className="px-6 py-4 text-left text-[11px] font-bold uppercase tracking-[0.2em] text-[#747963] dark:text-[#8B97B5]">Status</th>
                  <th className="px-6 py-4 text-right text-[11px] font-bold uppercase tracking-[0.2em] text-[#747963] dark:text-[#8B97B5]">Amount</th>
                  <th className="px-8 py-4 text-right text-[11px] font-bold uppercase tracking-[0.2em] text-[#747963] dark:text-[#8B97B5]">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#C4C9AF]/20">
                {exceptions.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="px-8 py-8">
                      <EmptyStateCard
                        variant="no-results"
                        title="No exception records found"
                        description="No transaction exceptions matched your current filters. Try resetting filters or widening the date range."
                        primaryAction={{ label: "Clear Filters", href: "/dashboard/admin/finance" }}
                        secondaryAction={{ label: "Open Transactions", href: "/dashboard/transactions" }}
                      />
                    </td>
                  </tr>
                ) : (
                  exceptions.map((transaction) => {
                    const isFailed = transaction.status === TransactionStatus.FAILED;
                    const reason = normalizeReasonLabel(parseExceptionReason(transaction));
                    const displayUser = transaction.user.name || transaction.user.email;

                    return (
                      <tr
                        key={transaction.id}
                        className={`transition-colors ${
                          isFailed ? "bg-[#FFDAD6]/25 hover:bg-[#FFDAD6]/45" : "hover:bg-[#F2F4ED] dark:bg-[#0B1227]/60"
                        }`}
                      >
                        <td className="px-8 py-5">
                          <Link
                            href={`/dashboard/admin/finance/${transaction.id}`}
                            className={`font-mono text-xs font-bold transition-colors hover:text-[#006C52] ${isFailed ? "text-[#BA1A1A]" : "text-[#191C18] dark:text-[#EFF2EB]"}`}
                          >
                            {transaction.reference}
                          </Link>
                        </td>
                        <td className="px-6 py-5">
                          <Link
                            href={transaction.escrow ? `/dashboard/escrows/${transaction.escrow.id}` : "/dashboard/escrows"}
                            className="text-sm font-semibold text-[#191C18] dark:text-[#EFF2EB] transition-colors hover:text-[#006C52]"
                          >
                            {transaction.escrow?.id || "-"}
                          </Link>
                        </td>
                        <td className="px-6 py-5">
                          <div className="flex items-center gap-3">
                            <div className="flex h-8 w-8 items-center justify-center rounded-full bg-[#E1E3DD] dark:bg-[#1B2540] text-[10px] font-bold text-[#444935] dark:text-[#9EA8CC]">
                              {initials(displayUser)}
                            </div>
                            <span className="text-sm font-medium text-[#191C18] dark:text-[#EFF2EB]">{displayUser}</span>
                          </div>
                        </td>
                        <td className="px-6 py-5">
                          <div className="flex items-center gap-2">
                            <span className={`h-1.5 w-1.5 rounded-full ${isFailed ? "bg-[#BA1A1A]" : "bg-[#747963]"}`} />
                            <span className={`text-xs font-semibold uppercase tracking-tight ${isFailed ? "text-[#BA1A1A]" : "text-[#444935] dark:text-[#9EA8CC]"}`}>
                              {reason}
                            </span>
                          </div>
                        </td>
                        <td className="px-6 py-5">
                          <span
                            className={`rounded-full px-3 py-1 text-[10px] font-bold uppercase tracking-widest ${
                              isFailed
                                ? "bg-[#FFDAD6] text-[#93000A]"
                                : "bg-[#E7E9E2] dark:bg-[#171F3D] text-[#444935] dark:text-[#9EA8CC]"
                            }`}
                          >
                            {transaction.status}
                          </span>
                        </td>
                        <td className="px-6 py-5 text-right">
                          <span className="font-mono font-bold text-[#191C18] dark:text-[#EFF2EB]">
                            {formatAmountWithDollar(transaction.amount, transaction.currency)}
                          </span>
                        </td>
                        <td className="px-8 py-5 text-right">
                          <AdminFinanceAction
                            escrowId={transaction.escrowId}
                            type={transaction.type as "PAYOUT" | "REFUND"}
                          />
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>

          <div className="flex items-center justify-between border-t border-[#C4C9AF] dark:border-[#2A3550]/20 bg-[#F2F4ED] dark:bg-[#0B1227]/30 px-8 py-4">
            <span className="text-xs text-[#747963] dark:text-[#8B97B5]">
              Showing {start} to {end} of {total} exceptions
            </span>
            <div className="flex items-center gap-1">
              {page > 1 ? (
                <Link
                  href={buildFinanceHref({ page: page - 1, q, status: statusFilter, type: typeFilter })}
                  className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#E7E9E2] dark:bg-[#171F3D] text-[#444935] dark:text-[#9EA8CC] hover:bg-[#C8F542]"
                >
                  <ChevronLeft className="h-4 w-4" />
                </Link>
              ) : (
                <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#E7E9E2] dark:bg-[#171F3D] text-[#A0A49A]">
                  <ChevronLeft className="h-4 w-4" />
                </span>
              )}

              {pageNumbers.map((pageNum) => (
                <Link
                  key={pageNum}
                  href={buildFinanceHref({ page: pageNum, q, status: statusFilter, type: typeFilter })}
                  className={`flex h-8 w-8 items-center justify-center rounded-lg text-xs font-bold ${
                    pageNum === page
                      ? "bg-[#C8F542] text-[#566E00]"
                      : "text-[#444935] dark:text-[#9EA8CC] hover:bg-[#E7E9E2] dark:bg-[#171F3D]"
                  }`}
                >
                  {pageNum}
                </Link>
              ))}

              {page < totalPages ? (
                <Link
                  href={buildFinanceHref({ page: page + 1, q, status: statusFilter, type: typeFilter })}
                  className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#E7E9E2] dark:bg-[#171F3D] text-[#444935] dark:text-[#9EA8CC] hover:bg-[#C8F542]"
                >
                  <ChevronRight className="h-4 w-4" />
                </Link>
              ) : (
                <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#E7E9E2] dark:bg-[#171F3D] text-[#A0A49A]">
                  <ChevronRight className="h-4 w-4" />
                </span>
              )}
            </div>
          </div>
        </section>

        <section className="mt-12">
          <div className="flex flex-col items-center justify-between gap-8 rounded-3xl bg-[#73FCCF] p-8 md:flex-row">
            <div className="max-w-3xl">
              <h3 className="text-4xl font-headline font-bold tracking-tight text-[#002117] md:text-2xl">Health Monitor</h3>
              <p className="mt-3 text-lg leading-relaxed text-[#00513D] md:text-base">
                Current system throughput is at {successRate.toFixed(1)}%. {topReasonText}
              </p>
            </div>

            <div className="relative flex h-48 w-48 items-center justify-center">
              <div className="absolute inset-0 rounded-full border-[12px] border-[#006C52]/20" />
              <div
                className="absolute inset-0 rounded-full border-[12px] border-[#C8F542] border-t-transparent border-r-transparent rotate-45"
                style={{ clipPath: `inset(${Math.max(0, 100 - successRate)}% 0 0 0)` }}
              />
              <div className="text-center">
                <span className="block font-mono text-5xl font-bold tracking-tight text-[#002117] md:text-3xl">
                  {successRate.toFixed(1)}%
                </span>
                <span className="text-[10px] font-bold uppercase tracking-[0.2em] text-[#00513D]/75">
                  Success Rate
                </span>
              </div>
            </div>
          </div>
        </section>
      </main>

      <button
        type="button"
        className="fixed bottom-10 right-10 z-50 flex h-16 w-16 items-center justify-center rounded-full bg-[#4F6600] text-white shadow-xl transition-transform hover:scale-105"
      >
        <span className="text-4xl leading-none">+</span>
      </button>

      <style>{`
        .admin-nav-link {
          display: flex;
          align-items: center;
          gap: 0.75rem;
          padding: 0.75rem 1.5rem;
          color: rgb(25 28 24 / 0.7);
          font-weight: 500;
          font-size: 0.875rem;
          transition: transform 200ms, background-color 200ms;
        }
        .admin-nav-link:hover {
          transform: translateX(0.25rem);
          background: rgb(248 250 243 / 0.5);
        }
      `}</style>
    </div>
  );
}


