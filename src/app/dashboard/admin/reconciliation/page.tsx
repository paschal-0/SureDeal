import Link from "next/link";
import { Prisma } from "@prisma/client";
import { redirect } from "next/navigation";
import { RoleScopedAdminShell } from "@/app/dashboard/admin/_components/role-shell";
import {
  PayoutApprovalActions,
  ReconciliationReviewActions,
} from "@/app/dashboard/admin/reconciliation/console-actions-client";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { hasAdminPermission } from "@/lib/rbac";
import { formatCurrency } from "@/lib/utils";

function toMeta(value: Prisma.JsonValue | null): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  return value as Record<string, unknown>;
}

function asNumber(value: unknown, fallback = 0) {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string") {
    const parsed = Number.parseInt(value, 10);
    if (Number.isFinite(parsed)) return parsed;
  }
  return fallback;
}

function summarizeContext(value: Prisma.JsonValue | null) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const data = value as Record<string, unknown>;
  const lines: string[] = [];
  if (typeof data.varianceKobo === "string") {
    lines.push(`variance: ${data.varianceKobo}`);
  }
  if (typeof data.expectedBalanceKobo === "string") {
    lines.push(`expected: ${data.expectedBalanceKobo}`);
  }
  if (typeof data.providerAvailableBalanceKobo === "string") {
    lines.push(`provider: ${data.providerAvailableBalanceKobo}`);
  }
  if (typeof data.bankAvailableBalanceKobo === "string") {
    lines.push(`bank: ${data.bankAvailableBalanceKobo}`);
  }
  return lines.length > 0 ? lines.join(" | ") : null;
}

function statusTone(status: string) {
  if (status === "HOLD") return "bg-[#FFDAD6] text-[#93000A]";
  if (status === "OPEN") return "bg-[#FFE0B2] text-[#9A4D00]";
  if (status === "ACKNOWLEDGED") return "bg-[#E7E9E2] text-[#444935]";
  if (status === "APPROVED") return "bg-[#C8F542] text-[#566E00]";
  return "bg-[#73FCCF] text-[#00513D]";
}

export default async function AdminReconciliationConsolePage() {
  const session = await auth();
  if (!session?.user?.id) redirect("/session-expired");
  const role = session.user.role;
  if (!role) redirect("/unauthorized");
  if (!hasAdminPermission(role, "FINANCE_MANAGE")) redirect("/unauthorized");

  const [items, awaitingPayouts] = await Promise.all([
    db.reconciliationReviewItem.findMany({
      where: { status: { in: ["OPEN", "ACKNOWLEDGED", "HOLD", "APPROVED"] } },
      include: {
        assignedAdmin: { select: { id: true, name: true, email: true } },
      },
      orderBy: [{ holdRecommended: "desc" }, { updatedAt: "desc" }],
      take: 80,
    }),
    db.transaction.findMany({
      where: {
        type: "PAYOUT",
        status: "PENDING",
        metadata: {
          path: ["orchestrationStatus"],
          equals: "AWAITING_APPROVAL",
        },
      },
      include: {
        payoutApprovals: { select: { id: true } },
        escrow: {
          select: {
            id: true,
            title: true,
            amount: true,
            currency: true,
          },
        },
      },
      orderBy: { createdAt: "asc" },
      take: 80,
    }),
  ]);

  return (
    <RoleScopedAdminShell
      role={role}
      title="Reconciliation Console"
      subtitle="Operator workflow for variance drilldown, payout hold/release controls, and approval queue handling."
      activeHref="/dashboard/admin/reconciliation"
      tabs={[
        { label: "Reconciliation", active: true },
        { label: "Operations Metrics", href: "/dashboard/admin/operations/metrics" },
        { label: "Finance Exceptions", href: "/dashboard/admin/finance" },
      ]}
      topActions={
        <div className="flex items-center gap-2">
          <Link
            href="/dashboard/admin/operations"
            className="rounded-full bg-[#E7E9E2] px-4 py-2 text-xs font-bold uppercase tracking-[0.12em] text-[#444935] dark:bg-[#171F3D] dark:text-[#9EA8CC]"
          >
            Run Jobs
          </Link>
        </div>
      }
    >
      <section className="rounded-2xl bg-white p-5 dark:bg-[#111A42]">
        <h2 className="text-lg font-bold">Review Queue</h2>
        <div className="mt-4 overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="text-[#747963] dark:text-[#8B97B5]">
                <th className="py-2">Issue</th>
                <th className="py-2">Status</th>
                <th className="py-2">Amount</th>
                <th className="py-2">Owner</th>
                <th className="py-2 text-right">Actions</th>
              </tr>
            </thead>
            <tbody>
              {items.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-6 text-[#747963] dark:text-[#8B97B5]">
                    No active reconciliation review items.
                  </td>
                </tr>
              ) : (
                items.map((item) => (
                  <tr key={item.id} className="border-t border-[#E1E3DD] align-top dark:border-[#1B2540]">
                    <td className="py-3 pr-3">
                      <p className="font-semibold">{item.title}</p>
                      <p className="mt-1 max-w-xl text-xs text-[#747963] dark:text-[#8B97B5]">{item.detail}</p>
                      {summarizeContext(item.context) ? (
                        <p className="mt-1 max-w-xl font-mono text-[10px] text-[#747963] dark:text-[#8B97B5]">
                          {summarizeContext(item.context)}
                        </p>
                      ) : null}
                    </td>
                    <td className="py-3">
                      <span className={`rounded-full px-2.5 py-1 text-[10px] font-bold uppercase ${statusTone(item.status)}`}>
                        {item.status}
                      </span>
                    </td>
                    <td className="py-3 font-mono text-xs">
                      {typeof item.amountKobo === "bigint" ? formatCurrency(item.amountKobo, "NGN") : "-"}
                    </td>
                    <td className="py-3 text-xs">
                      {item.assignedAdmin?.name || item.assignedAdmin?.email || "Unassigned"}
                    </td>
                    <td className="py-3 text-right">
                      <ReconciliationReviewActions itemId={item.id} />
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>

      <section className="mt-6 rounded-2xl bg-white p-5 dark:bg-[#111A42]">
        <h2 className="text-lg font-bold">Awaiting Payout Approvals</h2>
        <div className="mt-4 overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="text-[#747963] dark:text-[#8B97B5]">
                <th className="py-2">Escrow</th>
                <th className="py-2">Amount</th>
                <th className="py-2">Approval Stage</th>
                <th className="py-2 text-right">Action</th>
              </tr>
            </thead>
            <tbody>
              {awaitingPayouts.length === 0 ? (
                <tr>
                  <td colSpan={4} className="py-6 text-[#747963] dark:text-[#8B97B5]">
                    No payouts currently awaiting approval.
                  </td>
                </tr>
              ) : (
                awaitingPayouts.map((payout) => {
                  const metadata = toMeta(payout.metadata);
                  const requiredApprovals = Math.max(
                    1,
                    asNumber(metadata.requiredApprovals, payout.payoutApprovals.length > 1 ? 2 : 1)
                  );
                  const approvalCount = asNumber(
                    metadata.approvalCount,
                    payout.payoutApprovals.length
                  );

                  return (
                    <tr key={payout.id} className="border-t border-[#E1E3DD] dark:border-[#1B2540]">
                      <td className="py-3 pr-3">
                        <p className="font-semibold">{payout.escrow?.title || "Escrow"}</p>
                        <p className="text-xs text-[#747963] dark:text-[#8B97B5]">#{payout.escrow?.id.slice(0, 8)}</p>
                      </td>
                      <td className="py-3 font-mono text-xs">
                        {formatCurrency(payout.amount, payout.currency)}
                      </td>
                      <td className="py-3 text-xs">
                        {approvalCount}/{requiredApprovals} approvals
                      </td>
                      <td className="py-3 text-right">
                        <PayoutApprovalActions
                          payoutTransactionId={payout.id}
                          requiredApprovals={requiredApprovals}
                          approvalCount={approvalCount}
                        />
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </section>
    </RoleScopedAdminShell>
  );
}
