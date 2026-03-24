import Link from "next/link";
import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { AlertTriangle, ArrowLeft, Gavel, ShieldCheck } from "lucide-react";
import { formatCurrency } from "@/lib/utils";
import { AdminDisputeActions } from "./actions-client";
import { DisputeStatus } from "@prisma/client";

const OPEN_DISPUTE_STATUSES: DisputeStatus[] = [
  "OPEN",
  "UNDER_REVIEW",
  "EVIDENCE_REQUESTED",
  "ESCALATED",
];

export default async function AdminDisputesPage() {
  const session = await auth();
  if (!session?.user?.id) redirect("/auth/login");
  if (session.user.role !== "ADMIN") redirect("/dashboard");

  const disputes = await db.dispute.findMany({
    where: {
      status: { in: OPEN_DISPUTE_STATUSES },
    },
    include: {
      openedBy: { select: { name: true, email: true } },
      escrow: {
        select: {
          id: true,
          title: true,
          amount: true,
          currency: true,
          status: true,
          buyer: { select: { name: true, email: true } },
          seller: { select: { name: true, email: true } },
        },
      },
      evidence: {
        select: {
          id: true,
          fileName: true,
          fileType: true,
        },
      },
    },
    orderBy: { createdAt: "asc" },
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
            <ShieldCheck className="w-6 h-6 text-sd-primary-light" />
            Admin Dispute Queue
          </h1>
          <p className="text-sd-text-muted text-sm mt-1">
            Review open disputes and issue a final decision
          </p>
          <Link
            href="/dashboard/admin/kyc"
            className="text-sd-primary-light text-sm hover:underline inline-block mt-2"
          >
            Go to KYC queue
          </Link>
          <Link
            href="/dashboard/admin/audit"
            className="text-sd-primary-light text-sm hover:underline inline-block mt-2 ml-4"
          >
            Go to audit trail
          </Link>
          <Link
            href="/dashboard/admin/operations"
            className="text-sd-primary-light text-sm hover:underline inline-block mt-2 ml-4"
          >
            Go to operations
          </Link>
          <Link
            href="/dashboard/admin/finance"
            className="text-sd-primary-light text-sm hover:underline inline-block mt-2 ml-4"
          >
            Go to finance exceptions
          </Link>
        </div>

        {disputes.length === 0 ? (
          <div className="glass-card p-12 text-center">
            <Gavel className="w-12 h-12 text-sd-text-muted/40 mx-auto mb-4" />
            <p className="text-lg font-semibold mb-2">No open disputes</p>
            <p className="text-sd-text-muted text-sm">
              All dispute tickets are currently resolved.
            </p>
          </div>
        ) : (
          <div className="space-y-4">
            {disputes.map((dispute) => (
              <div key={dispute.id} className="glass-card p-6">
                <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-4 mb-5">
                  <div>
                    <div className="flex items-center gap-2 mb-2">
                      <span className="px-2 py-0.5 rounded-full text-xs font-medium bg-red-100 text-red-700">
                        {dispute.status.replaceAll("_", " ")}
                      </span>
                      <span className="text-xs text-sd-text-muted">
                        Opened {new Date(dispute.createdAt).toLocaleString("en-NG")}
                      </span>
                    </div>
                    <h2 className="text-lg font-semibold">{dispute.escrow.title}</h2>
                    <p className="text-sd-text-muted text-sm mt-1">
                      Reason: {dispute.reason.replaceAll("_", " ")}
                    </p>
                    <p className="text-sd-text-muted text-sm mt-1">
                      Opened by: {dispute.openedBy.name || dispute.openedBy.email}
                    </p>
                    <p className="text-sd-text-muted text-sm mt-1">
                      Buyer: {dispute.escrow.buyer.name || dispute.escrow.buyer.email}
                    </p>
                    <p className="text-sd-text-muted text-sm mt-1">
                      Seller: {dispute.escrow.seller.name || dispute.escrow.seller.email}
                    </p>
                    <p className="text-sm mt-3">{dispute.description}</p>
                  </div>
                  <div className="lg:text-right">
                    <p className="font-semibold">
                      {formatCurrency(dispute.escrow.amount, dispute.escrow.currency)}
                    </p>
                    <p className="text-xs text-sd-text-muted mt-1">
                      Evidence files: {dispute.evidence.length}
                    </p>
                    {dispute.evidence.length > 0 && (
                      <div className="mt-2 space-y-1">
                        {dispute.evidence.map((evidence) => (
                          <a
                            key={evidence.id}
                            href={`/api/disputes/${dispute.id}/evidence/${evidence.id}/download`}
                            className="block text-xs text-sd-primary-light hover:underline"
                          >
                            {evidence.fileName} ({evidence.fileType})
                          </a>
                        ))}
                      </div>
                    )}
                    <Link
                      href={`/dashboard/escrows/${dispute.escrow.id}`}
                      className="text-sd-primary-light text-sm hover:underline"
                    >
                      View Escrow
                    </Link>
                  </div>
                </div>

                <div className="border-t border-sd-border pt-4">
                  <div className="flex items-center gap-2 text-sm text-sd-text-muted mb-3">
                    <AlertTriangle className="w-4 h-4 text-sd-warning" />
                    Admin Decision
                  </div>
                  <AdminDisputeActions disputeId={dispute.id} />
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
