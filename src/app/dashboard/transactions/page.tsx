import Link from "next/link";
import { Prisma, TransactionStatus, TransactionType } from "@prisma/client";
import { ArrowLeft, Download, Receipt, SearchX } from "lucide-react";
import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { formatCurrency } from "@/lib/utils";

const PAGE_SIZE = 20;

const TYPE_FILTERS: Array<{ label: string; value: "ALL" | TransactionType }> = [
  { label: "All Types", value: "ALL" },
  { label: "Funding", value: "FUNDING" },
  { label: "Payout", value: "PAYOUT" },
  { label: "Refund", value: "REFUND" },
  { label: "Release", value: "RELEASE" },
  { label: "Fee", value: "FEE" },
  { label: "Reversal", value: "REVERSAL" },
];

const STATUS_FILTERS: Array<{ label: string; value: "ALL" | TransactionStatus }> = [
  { label: "All Statuses", value: "ALL" },
  { label: "Pending", value: "PENDING" },
  { label: "Completed", value: "COMPLETED" },
  { label: "Failed", value: "FAILED" },
  { label: "Reversed", value: "REVERSED" },
];

const TYPE_COLORS: Record<TransactionType, string> = {
  FUNDING: "bg-blue-100 text-blue-700",
  RELEASE: "bg-green-100 text-green-700",
  REFUND: "bg-orange-100 text-orange-700",
  FEE: "bg-purple-100 text-purple-700",
  PAYOUT: "bg-emerald-100 text-emerald-700",
  REVERSAL: "bg-gray-100 text-gray-700",
};

const STATUS_COLORS: Record<TransactionStatus, string> = {
  PENDING: "bg-yellow-100 text-yellow-700",
  COMPLETED: "bg-emerald-100 text-emerald-700",
  FAILED: "bg-red-100 text-red-700",
  REVERSED: "bg-gray-100 text-gray-700",
};

function formatType(type: TransactionType) {
  return type.replaceAll("_", " ");
}

function parseDateFilter(value: string | undefined, endOfDay: boolean) {
  if (!value) return undefined;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;

  const parsed = new Date(
    endOfDay ? `${value}T23:59:59.999Z` : `${value}T00:00:00.000Z`
  );
  if (Number.isNaN(parsed.getTime())) return null;
  return parsed;
}

function buildFilterHref(params: {
  page?: number;
  type?: "ALL" | TransactionType;
  status?: "ALL" | TransactionStatus;
  from?: string;
  to?: string;
}) {
  const query = new URLSearchParams();

  if (params.page && params.page > 1) {
    query.set("page", params.page.toString());
  }
  if (params.type && params.type !== "ALL") {
    query.set("type", params.type);
  }
  if (params.status && params.status !== "ALL") {
    query.set("status", params.status);
  }
  if (params.from) {
    query.set("from", params.from);
  }
  if (params.to) {
    query.set("to", params.to);
  }

  const queryString = query.toString();
  return queryString
    ? `/dashboard/transactions?${queryString}`
    : "/dashboard/transactions";
}

export default async function TransactionsPage({
  searchParams,
}: {
  searchParams: Promise<{
    page?: string;
    type?: string;
    status?: string;
    from?: string;
    to?: string;
  }>;
}) {
  const session = await auth();
  if (!session?.user?.id) redirect("/auth/login");

  const isAdmin = session.user.role === "ADMIN";
  const params = await searchParams;
  const page = Math.max(1, Number.parseInt(params.page || "1", 10));

  const typeFilter =
    params.type && Object.values(TransactionType).includes(params.type as TransactionType)
      ? (params.type as TransactionType)
      : undefined;
  const statusFilter =
    params.status &&
    Object.values(TransactionStatus).includes(params.status as TransactionStatus)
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

  const where: Prisma.TransactionWhereInput = {
    ...(typeFilter ? { type: typeFilter } : {}),
    ...(statusFilter ? { status: statusFilter } : {}),
    ...(!hasInvalidDate && (fromDate || toDate)
      ? {
          createdAt: {
            ...(fromDate ? { gte: fromDate } : {}),
            ...(toDate ? { lte: toDate } : {}),
          },
        }
      : {}),
    ...(isAdmin ? {} : { userId: session.user.id }),
  };

  const skip = (page - 1) * PAGE_SIZE;

  const [transactions, total, completedSum, pendingCount, failedCount] =
    await Promise.all([
      db.transaction.findMany({
        where,
        include: {
          escrow: {
            select: {
              id: true,
              title: true,
            },
          },
          user: {
            select: {
              id: true,
              name: true,
              email: true,
            },
          },
        },
        orderBy: { createdAt: "desc" },
        skip,
        take: PAGE_SIZE,
      }),
      db.transaction.count({ where }),
      db.transaction.aggregate({
        where: { ...where, status: "COMPLETED" },
        _sum: { amount: true },
      }),
      db.transaction.count({
        where: { ...where, status: "PENDING" },
      }),
      db.transaction.count({
        where: { ...where, status: "FAILED" },
      }),
    ]);

  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const currentCompletedAmount = completedSum._sum.amount ?? BigInt(0);
  const exportHref = buildFilterHref({
    type: typeFilter ?? "ALL",
    status: statusFilter ?? "ALL",
    ...(hasInvalidDate ? {} : { from, to }),
  }).replace("/dashboard/transactions", "/api/transactions/export");

  return (
    <div className="min-h-screen bg-sd-bg-dark p-6 lg:p-10">
      <div className="max-w-6xl mx-auto">
        <Link
          href="/dashboard"
          className="inline-flex items-center gap-2 text-sd-text-muted hover:text-sd-text text-sm mb-6 transition-colors"
        >
          <ArrowLeft className="w-4 h-4" /> Back to Dashboard
        </Link>

        <div className="mb-8">
          <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-4">
            <div>
              <h1 className="text-2xl font-bold flex items-center gap-2">
                <Receipt className="w-6 h-6 text-sd-primary-light" />
                Transactions
              </h1>
              <p className="text-sd-text-muted text-sm mt-1">
                {isAdmin
                  ? "Platform-wide transaction ledger view"
                  : "Your funding, payout, and refund history"}
              </p>
            </div>
            <a href={exportHref} className="btn-secondary text-sm">
              <Download className="w-4 h-4" /> Export CSV
            </a>
          </div>
        </div>

        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
          <div className="glass-card p-4">
            <p className="text-sm text-sd-text-muted">Total Records</p>
            <p className="text-xl font-bold mt-1">{total}</p>
          </div>
          <div className="glass-card p-4">
            <p className="text-sm text-sd-text-muted">Completed Value</p>
            <p className="text-xl font-bold mt-1">
              {formatCurrency(currentCompletedAmount)}
            </p>
          </div>
          <div className="glass-card p-4">
            <p className="text-sm text-sd-text-muted">Pending</p>
            <p className="text-xl font-bold mt-1">{pendingCount}</p>
          </div>
          <div className="glass-card p-4">
            <p className="text-sm text-sd-text-muted">Failed</p>
            <p className="text-xl font-bold mt-1">{failedCount}</p>
          </div>
        </div>

        <div className="glass-card p-4 mb-6 space-y-4">
          <div>
            <p className="text-xs text-sd-text-muted mb-2">Type</p>
            <div className="flex flex-wrap gap-2">
              {TYPE_FILTERS.map((filter) => {
                const active =
                  (filter.value === "ALL" && !typeFilter) || filter.value === typeFilter;
                return (
                  <Link
                    key={filter.value}
                    href={buildFilterHref({
                      type: filter.value,
                      status: statusFilter ?? "ALL",
                      ...(hasInvalidDate ? {} : { from, to }),
                    })}
                    className={`px-3 py-1.5 rounded-full text-xs border transition-colors ${
                      active
                        ? "bg-sd-primary/15 border-sd-primary/30 text-sd-primary-light"
                        : "border-sd-border text-sd-text-muted hover:text-sd-text"
                    }`}
                  >
                    {filter.label}
                  </Link>
                );
              })}
            </div>
          </div>

          <div>
            <p className="text-xs text-sd-text-muted mb-2">Status</p>
            <div className="flex flex-wrap gap-2">
              {STATUS_FILTERS.map((filter) => {
                const active =
                  (filter.value === "ALL" && !statusFilter) ||
                  filter.value === statusFilter;
                return (
                  <Link
                    key={filter.value}
                    href={buildFilterHref({
                      type: typeFilter ?? "ALL",
                      status: filter.value,
                      ...(hasInvalidDate ? {} : { from, to }),
                    })}
                    className={`px-3 py-1.5 rounded-full text-xs border transition-colors ${
                      active
                        ? "bg-sd-primary/15 border-sd-primary/30 text-sd-primary-light"
                        : "border-sd-border text-sd-text-muted hover:text-sd-text"
                    }`}
                  >
                    {filter.label}
                  </Link>
                );
              })}
            </div>
          </div>

          <div className="pt-2 border-t border-sd-border">
            <p className="text-xs text-sd-text-muted mb-2">Date Range</p>
            <form method="GET" className="grid sm:grid-cols-4 gap-3 items-end">
              <div>
                <label className="block text-xs text-sd-text-muted mb-1">From</label>
                <input
                  type="date"
                  name="from"
                  defaultValue={from}
                  className="input-field !py-2 !text-sm"
                />
              </div>
              <div>
                <label className="block text-xs text-sd-text-muted mb-1">To</label>
                <input
                  type="date"
                  name="to"
                  defaultValue={to}
                  className="input-field !py-2 !text-sm"
                />
              </div>
              {typeFilter && <input type="hidden" name="type" value={typeFilter} />}
              {statusFilter && <input type="hidden" name="status" value={statusFilter} />}
              <button type="submit" className="btn-primary text-sm !py-2.5 justify-center">
                Apply Date Filter
              </button>
              <Link
                href={buildFilterHref({
                  type: typeFilter ?? "ALL",
                  status: statusFilter ?? "ALL",
                })}
                className="btn-secondary text-sm !py-2.5 justify-center"
              >
                Clear Dates
              </Link>
            </form>
            {hasInvalidDate && (
              <p className="text-xs text-sd-danger mt-2">
                Invalid date filter. Use YYYY-MM-DD and ensure from is not after to.
              </p>
            )}
          </div>
        </div>

        {transactions.length === 0 ? (
          <div className="glass-card p-12 text-center">
            <SearchX className="w-12 h-12 text-sd-text-muted/40 mx-auto mb-4" />
            <p className="text-lg font-semibold mb-2">No transactions found</p>
            <p className="text-sd-text-muted text-sm">
              Try adjusting your type, status, or date filters.
            </p>
          </div>
        ) : (
          <div className="glass-card overflow-hidden">
            <div className="divide-y divide-sd-border">
              {transactions.map((transaction) => (
                <div
                  key={transaction.id}
                  className="p-4 sm:p-5 flex flex-col lg:flex-row lg:items-start justify-between gap-4"
                >
                  <div>
                    <div className="flex flex-wrap items-center gap-2 mb-2">
                      <span
                        className={`px-2 py-0.5 rounded-full text-xs font-medium ${
                          TYPE_COLORS[transaction.type]
                        }`}
                      >
                        {formatType(transaction.type)}
                      </span>
                      <span
                        className={`px-2 py-0.5 rounded-full text-xs font-medium ${
                          STATUS_COLORS[transaction.status]
                        }`}
                      >
                        {transaction.status}
                      </span>
                    </div>

                    <p className="font-semibold text-sm">
                      {transaction.escrow ? (
                        <Link
                          href={`/dashboard/escrows/${transaction.escrow.id}`}
                          className="hover:underline"
                        >
                          {transaction.escrow.title}
                        </Link>
                      ) : (
                        "Standalone transaction"
                      )}
                    </p>
                    <p className="text-xs text-sd-text-muted mt-1 break-all">
                      Ref: {transaction.reference}
                    </p>
                    {transaction.externalRef && (
                      <p className="text-xs text-sd-text-muted mt-1 break-all">
                        Provider Ref: {transaction.externalRef}
                      </p>
                    )}
                    {transaction.description && (
                      <p className="text-sm text-sd-text-muted mt-2">
                        {transaction.description}
                      </p>
                    )}
                    {isAdmin && (
                      <p className="text-xs text-sd-text-muted mt-2">
                        User: {transaction.user.name || transaction.user.email} (
                        {transaction.user.email})
                      </p>
                    )}
                  </div>

                  <div className="lg:text-right">
                    <p className="font-semibold">{formatCurrency(transaction.amount)}</p>
                    <p className="text-xs text-sd-text-muted mt-1">{transaction.currency}</p>
                    <p className="text-xs text-sd-text-muted mt-2">
                      {new Intl.DateTimeFormat("en-NG", {
                        dateStyle: "medium",
                        timeStyle: "short",
                      }).format(transaction.createdAt)}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        <div className="mt-6 flex items-center justify-between text-sm">
          <p className="text-sd-text-muted">
            Page {page} of {totalPages}
          </p>
          <div className="flex items-center gap-2">
            {page > 1 ? (
              <Link
                href={buildFilterHref({
                  page: page - 1,
                  type: typeFilter ?? "ALL",
                  status: statusFilter ?? "ALL",
                  ...(hasInvalidDate ? {} : { from, to }),
                })}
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
                href={buildFilterHref({
                  page: page + 1,
                  type: typeFilter ?? "ALL",
                  status: statusFilter ?? "ALL",
                  ...(hasInvalidDate ? {} : { from, to }),
                })}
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
      </div>
    </div>
  );
}
