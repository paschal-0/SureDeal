import Link from "next/link";
import { redirect } from "next/navigation";
import { ArrowLeft, Banknote, CircleAlert } from "lucide-react";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { formatCurrency } from "@/lib/utils";
import { AdminFinanceAction } from "./actions-client";

const STATUS_COLORS: Record<string, string> = {
  PENDING: "bg-yellow-100 text-yellow-700",
  FAILED: "bg-red-100 text-red-700",
};

const TYPE_COLORS: Record<string, string> = {
  PAYOUT: "bg-emerald-100 text-emerald-700",
  REFUND: "bg-orange-100 text-orange-700",
};

export default async function AdminFinancePage() {
  const session = await auth();
  if (!session?.user?.id) redirect("/auth/login");
  if (session.user.role !== "ADMIN") redirect("/dashboard");

  const transactions = await db.transaction.findMany({
    where: {
      type: { in: ["PAYOUT", "REFUND"] },
      status: { in: ["PENDING", "FAILED"] },
    },
    include: {
      escrow: {
        select: {
          id: true,
          title: true,
          status: true,
          buyer: { select: { name: true, email: true } },
          seller: { select: { name: true, email: true } },
        },
      },
      user: {
        select: {
          name: true,
          email: true,
        },
      },
    },
    orderBy: [{ status: "desc" }, { createdAt: "asc" }],
    take: 120,
  });

  const payoutCount = transactions.filter((t) => t.type === "PAYOUT").length;
  const refundCount = transactions.filter((t) => t.type === "REFUND").length;
  const failedCount = transactions.filter((t) => t.status === "FAILED").length;
  const pendingCount = transactions.filter((t) => t.status === "PENDING").length;

  return (
    <div className="min-h-screen bg-sd-bg-dark p-6 lg:p-10">
      <div className="max-w-6xl mx-auto space-y-6">
        <Link
          href="/dashboard"
          className="inline-flex items-center gap-2 text-sd-text-muted hover:text-sd-text text-sm transition-colors"
        >
          <ArrowLeft className="w-4 h-4" /> Back to Dashboard
        </Link>

        <div>
          <h1 className="text-2xl font-bold flex items-center gap-2">
            <Banknote className="w-6 h-6 text-sd-primary-light" />
            Admin Finance Exceptions
          </h1>
          <p className="text-sd-text-muted text-sm mt-1">
            Pending/failed payout and refund transactions requiring operator attention.
          </p>
          <div className="flex flex-wrap gap-3 mt-2 text-sm">
            <Link href="/dashboard/admin/operations" className="text-sd-primary-light hover:underline">
              Go to operations
            </Link>
            <Link href="/dashboard/transactions" className="text-sd-primary-light hover:underline">
              Go to transaction ledger
            </Link>
          </div>
        </div>

        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="glass-card p-4">
            <p className="text-xs text-sd-text-muted">Payout Exceptions</p>
            <p className="text-xl font-bold mt-1">{payoutCount}</p>
          </div>
          <div className="glass-card p-4">
            <p className="text-xs text-sd-text-muted">Refund Exceptions</p>
            <p className="text-xl font-bold mt-1">{refundCount}</p>
          </div>
          <div className="glass-card p-4">
            <p className="text-xs text-sd-text-muted">Failed</p>
            <p className="text-xl font-bold mt-1">{failedCount}</p>
          </div>
          <div className="glass-card p-4">
            <p className="text-xs text-sd-text-muted">Pending</p>
            <p className="text-xl font-bold mt-1">{pendingCount}</p>
          </div>
        </div>

        {transactions.length === 0 ? (
          <div className="glass-card p-12 text-center">
            <CircleAlert className="w-12 h-12 text-sd-text-muted/40 mx-auto mb-4" />
            <p className="text-lg font-semibold mb-2">No financial exceptions</p>
            <p className="text-sd-text-muted text-sm">
              All payout/refund transactions are currently healthy.
            </p>
          </div>
        ) : (
          <div className="glass-card overflow-hidden divide-y divide-sd-border">
            {transactions.map((transaction) => (
              <div key={transaction.id} className="p-4 sm:p-5">
                <div className="flex flex-col xl:flex-row xl:items-start xl:justify-between gap-4">
                  <div className="space-y-1">
                    <div className="flex items-center gap-2">
                      <span
                        className={`px-2 py-0.5 rounded-full text-xs font-medium ${
                          TYPE_COLORS[transaction.type] || "bg-gray-100 text-gray-700"
                        }`}
                      >
                        {transaction.type}
                      </span>
                      <span
                        className={`px-2 py-0.5 rounded-full text-xs font-medium ${
                          STATUS_COLORS[transaction.status] || "bg-gray-100 text-gray-700"
                        }`}
                      >
                        {transaction.status}
                      </span>
                    </div>
                    <p className="font-semibold text-sm break-all">
                      Ref: {transaction.reference}
                    </p>
                    {transaction.externalRef && (
                      <p className="text-xs text-sd-text-muted break-all">
                        Provider Ref: {transaction.externalRef}
                      </p>
                    )}
                    <p className="text-xs text-sd-text-muted">
                      User: {transaction.user.name || transaction.user.email} ({transaction.user.email})
                    </p>
                    {transaction.escrow ? (
                      <p className="text-xs text-sd-text-muted">
                        Escrow:{" "}
                        <Link
                          href={`/dashboard/escrows/${transaction.escrow.id}`}
                          className="text-sd-primary-light hover:underline"
                        >
                          {transaction.escrow.title}
                        </Link>{" "}
                        ({transaction.escrow.status})
                      </p>
                    ) : (
                      <p className="text-xs text-sd-text-muted">Escrow: N/A</p>
                    )}
                    <p className="text-xs text-sd-text-muted">
                      Created: {new Date(transaction.createdAt).toLocaleString("en-NG")}
                    </p>
                  </div>

                  <div className="xl:text-right space-y-2">
                    <p className="font-semibold">{formatCurrency(transaction.amount, transaction.currency)}</p>
                    <p className="text-xs text-sd-text-muted">{transaction.currency}</p>
                    <AdminFinanceAction
                      escrowId={transaction.escrowId}
                      type={transaction.type as "PAYOUT" | "REFUND"}
                    />
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
