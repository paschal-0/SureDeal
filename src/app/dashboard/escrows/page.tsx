import Link from "next/link";
import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { formatCurrency, getStatusColor, getStatusLabel } from "@/lib/utils";
import { ArrowLeft, Filter, Package, Plus } from "lucide-react";
import { EscrowStatus } from "@prisma/client";

const STATUS_FILTERS: Array<{ label: string; value: "ALL" | EscrowStatus }> = [
  { label: "All", value: "ALL" },
  { label: "Awaiting Payment", value: EscrowStatus.AWAITING_PAYMENT },
  { label: "Funded", value: EscrowStatus.FUNDED },
  { label: "Delivered", value: EscrowStatus.DELIVERED },
  { label: "Completed", value: EscrowStatus.COMPLETED },
  { label: "Disputed", value: EscrowStatus.DISPUTED },
  { label: "Settled", value: EscrowStatus.SETTLED },
  { label: "Refunded", value: EscrowStatus.REFUNDED },
  { label: "Cancelled", value: EscrowStatus.CANCELLED },
];

function getFilterLink(status: "ALL" | EscrowStatus) {
  return status === "ALL"
    ? "/dashboard/escrows"
    : `/dashboard/escrows?status=${status}`;
}

export default async function EscrowsListPage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string }>;
}) {
  const session = await auth();
  if (!session?.user?.id) redirect("/auth/login");

  const { status } = await searchParams;
  const statusFilter =
    status && Object.values(EscrowStatus).includes(status as EscrowStatus)
      ? (status as EscrowStatus)
      : undefined;

  const escrows = await db.escrow.findMany({
    where: {
      OR: [{ buyerId: session.user.id }, { sellerId: session.user.id }],
      ...(statusFilter ? { status: statusFilter } : {}),
    },
    include: {
      buyer: { select: { id: true, name: true, email: true } },
      seller: { select: { id: true, name: true, email: true } },
    },
    orderBy: { createdAt: "desc" },
  });

  return (
    <div className="min-h-screen bg-sd-bg-dark p-6 lg:p-10">
      <div className="max-w-6xl mx-auto">
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 mb-8">
          <div>
            <Link
              href="/dashboard"
              className="inline-flex items-center gap-2 text-sd-text-muted hover:text-sd-text text-sm mb-3 transition-colors"
            >
              <ArrowLeft className="w-4 h-4" /> Back to Dashboard
            </Link>
            <h1 className="text-2xl font-bold">My Escrows</h1>
            <p className="text-sd-text-muted text-sm mt-1">
              Track all deals where you are a buyer or seller
            </p>
          </div>
          <Link href="/dashboard/escrows/new" className="btn-primary text-sm">
            <Plus className="w-4 h-4" /> New Escrow
          </Link>
        </div>

        <div className="glass-card p-4 mb-6">
          <div className="flex items-center gap-2 mb-3 text-sm text-sd-text-muted">
            <Filter className="w-4 h-4" />
            Filter by status
          </div>
          <div className="flex flex-wrap gap-2">
            {STATUS_FILTERS.map((filter) => {
              const active =
                (filter.value === "ALL" && !statusFilter) ||
                filter.value === statusFilter;

              return (
                <Link
                  key={filter.value}
                  href={getFilterLink(filter.value)}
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

        {escrows.length === 0 ? (
          <div className="glass-card p-12 text-center">
            <Package className="w-12 h-12 text-sd-text-muted/40 mx-auto mb-4" />
            <p className="text-lg font-semibold mb-2">No escrows found</p>
            <p className="text-sd-text-muted text-sm mb-5">
              Create your first escrow to start transacting securely.
            </p>
            <Link href="/dashboard/escrows/new" className="btn-primary">
              <Plus className="w-4 h-4" /> Create Escrow
            </Link>
          </div>
        ) : (
          <div className="glass-card overflow-hidden divide-y divide-sd-border">
            {escrows.map((escrow) => {
              const isBuyer = escrow.buyerId === session.user.id;
              const counterparty = isBuyer ? escrow.seller : escrow.buyer;

              return (
                <Link
                  key={escrow.id}
                  href={`/dashboard/escrows/${escrow.id}`}
                  className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 p-5 hover:bg-sd-bg-card-hover transition-colors"
                >
                  <div>
                    <p className="font-semibold">{escrow.title}</p>
                    <p className="text-sd-text-muted text-sm mt-1">
                      {isBuyer ? "Seller" : "Buyer"}:{" "}
                      {counterparty.name || counterparty.email}
                    </p>
                    <p className="text-sd-text-muted text-xs mt-1">
                      Created {new Date(escrow.createdAt).toLocaleDateString("en-NG")}
                    </p>
                  </div>
                  <div className="sm:text-right">
                    <p className="font-semibold">{formatCurrency(escrow.amount)}</p>
                    <span
                      className={`inline-block mt-1 px-2 py-0.5 rounded-full text-xs font-medium ${getStatusColor(
                        escrow.status
                      )}`}
                    >
                      {getStatusLabel(escrow.status)}
                    </span>
                  </div>
                </Link>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
