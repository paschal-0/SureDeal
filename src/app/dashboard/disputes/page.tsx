import Link from "next/link";
import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { formatCurrency, getStatusColor, getStatusLabel } from "@/lib/utils";
import { AlertTriangle, ArrowLeft, Gavel } from "lucide-react";

const DISPUTE_STATUS_COLORS: Record<string, string> = {
  OPEN: "bg-red-100 text-red-700",
  UNDER_REVIEW: "bg-yellow-100 text-yellow-700",
  EVIDENCE_REQUESTED: "bg-indigo-100 text-indigo-700",
  RESOLVED_BUYER: "bg-emerald-100 text-emerald-700",
  RESOLVED_SELLER: "bg-emerald-100 text-emerald-700",
  ESCALATED: "bg-orange-100 text-orange-700",
  CLOSED: "bg-gray-100 text-gray-700",
};

function formatDisputeStatus(status: string) {
  return status.replaceAll("_", " ");
}

export default async function DisputesPage() {
  const session = await auth();
  if (!session?.user?.id) redirect("/auth/login");

  const disputes = await db.dispute.findMany({
    where: {
      OR: [
        { openedById: session.user.id },
        { escrow: { buyerId: session.user.id } },
        { escrow: { sellerId: session.user.id } },
      ],
    },
    include: {
      openedBy: { select: { id: true, name: true, email: true } },
      escrow: {
        select: {
          id: true,
          title: true,
          amount: true,
          status: true,
          buyerId: true,
          sellerId: true,
          buyer: { select: { name: true, email: true } },
          seller: { select: { name: true, email: true } },
        },
      },
    },
    orderBy: { createdAt: "desc" },
  });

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
          <h1 className="text-2xl font-bold flex items-center gap-2">
            <Gavel className="w-6 h-6 text-sd-warning" />
            Disputes
          </h1>
          <p className="text-sd-text-muted text-sm mt-1">
            Review all disputes related to your escrows
          </p>
        </div>

        {disputes.length === 0 ? (
          <div className="glass-card p-12 text-center">
            <AlertTriangle className="w-12 h-12 text-sd-text-muted/40 mx-auto mb-4" />
            <p className="text-lg font-semibold mb-2">No disputes yet</p>
            <p className="text-sd-text-muted text-sm">
              Great. Your transactions are currently dispute-free.
            </p>
          </div>
        ) : (
          <div className="glass-card divide-y divide-sd-border overflow-hidden">
            {disputes.map((dispute) => {
              const isBuyer = dispute.escrow.buyerId === session.user.id;
              const counterparty = isBuyer
                ? dispute.escrow.seller
                : dispute.escrow.buyer;

              return (
                <div key={dispute.id} className="p-5">
                  <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-4">
                    <div>
                      <div className="flex items-center gap-2 mb-2">
                        <span
                          className={`px-2 py-0.5 rounded-full text-xs font-medium ${
                            DISPUTE_STATUS_COLORS[dispute.status] ||
                            "bg-gray-100 text-gray-700"
                          }`}
                        >
                          {formatDisputeStatus(dispute.status)}
                        </span>
                        <span className="text-xs text-sd-text-muted">
                          {new Date(dispute.createdAt).toLocaleString("en-NG")}
                        </span>
                      </div>
                      <h2 className="font-semibold">{dispute.escrow.title}</h2>
                      <p className="text-sd-text-muted text-sm mt-1">
                        Reason: {formatDisputeStatus(dispute.reason)}
                      </p>
                      <p className="text-sd-text-muted text-sm mt-1">
                        Counterparty: {counterparty.name || counterparty.email}
                      </p>
                      <p className="text-sd-text-muted text-sm mt-1">
                        Escrow status:{" "}
                        <span
                          className={`inline-block px-2 py-0.5 rounded-full text-xs font-medium ${getStatusColor(
                            dispute.escrow.status
                          )}`}
                        >
                          {getStatusLabel(dispute.escrow.status)}
                        </span>
                      </p>
                      <p className="text-sm mt-3">{dispute.description}</p>
                    </div>
                    <div className="lg:text-right">
                      <p className="font-semibold">
                        {formatCurrency(dispute.escrow.amount)}
                      </p>
                      <Link
                        href={`/dashboard/escrows/${dispute.escrow.id}`}
                        className="text-sd-primary-light text-sm hover:underline"
                      >
                        View Escrow
                      </Link>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
