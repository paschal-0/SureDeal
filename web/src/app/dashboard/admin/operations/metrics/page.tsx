import Link from "next/link";
import { redirect } from "next/navigation";
import { RoleScopedAdminShell } from "@/app/dashboard/admin/_components/role-shell";
import { auth } from "@/lib/auth";
import { buildOperationsMetricsSnapshot } from "@/lib/operations-metrics";
import { hasAdminPermission } from "@/lib/rbac";

function pct(value: number | null) {
  if (value === null) return "N/A";
  return `${(value * 100).toFixed(1)}%`;
}

export default async function AdminOperationsMetricsPage() {
  const session = await auth();
  if (!session?.user?.id) redirect("/session-expired");
  const role = session.user.role;
  if (!role) redirect("/unauthorized");
  if (!hasAdminPermission(role, "OPERATIONS_RUN")) redirect("/unauthorized");

  const snapshot = await buildOperationsMetricsSnapshot();

  return (
    <RoleScopedAdminShell
      role={role}
      title="Operations Metrics"
      subtitle="Real-time operations and dispute quality snapshot for production oversight."
      activeHref="/dashboard/admin/operations/metrics"
      tabs={[
        { label: "Runs", href: "/dashboard/admin/operations" },
        { label: "Metrics", active: true },
        { label: "Reconciliation Console", href: "/dashboard/admin/reconciliation" },
        { label: "Incident Console", href: "/dashboard/admin/incidents" },
      ]}
      topActions={
        <div className="flex items-center gap-2">
          <Link
            href="/api/admin/operations/metrics"
            className="rounded-full bg-[#C8F542] px-4 py-2 text-xs font-bold uppercase tracking-[0.12em] text-[#566E00]"
          >
            API Snapshot
          </Link>
        </div>
      }
    >
      <section className="grid grid-cols-1 gap-4 md:grid-cols-4">
        <div className="rounded-2xl bg-white p-5 dark:bg-[#111A42]">
          <p className="text-xs font-bold uppercase tracking-[0.16em] text-[#747963] dark:text-[#8B97B5]">
            Funded Escrows
          </p>
          <p className="mt-2 text-4xl font-black">{snapshot.fundedEscrows}</p>
        </div>
        <div className="rounded-2xl bg-white p-5 dark:bg-[#111A42]">
          <p className="text-xs font-bold uppercase tracking-[0.16em] text-[#747963] dark:text-[#8B97B5]">
            Settled Escrows
          </p>
          <p className="mt-2 text-4xl font-black text-[#006E2D]">{snapshot.settledEscrows}</p>
        </div>
        <div className="rounded-2xl bg-white p-5 dark:bg-[#111A42]">
          <p className="text-xs font-bold uppercase tracking-[0.16em] text-[#747963] dark:text-[#8B97B5]">
            Pending Payouts
          </p>
          <p className="mt-2 text-4xl font-black text-[#9A4D00]">{snapshot.pendingPayouts}</p>
        </div>
        <div className="rounded-2xl bg-white p-5 dark:bg-[#111A42]">
          <p className="text-xs font-bold uppercase tracking-[0.16em] text-[#747963] dark:text-[#8B97B5]">
            Dead-lettered
          </p>
          <p className="mt-2 text-4xl font-black text-[#BA1A1A]">{snapshot.deadLetteredPayouts}</p>
        </div>
      </section>

      <section className="mt-6 grid grid-cols-1 gap-4 lg:grid-cols-2">
        <div className="rounded-2xl bg-white p-5 dark:bg-[#111A42]">
          <h2 className="text-lg font-bold">Dispute Quality (30d)</h2>
          <dl className="mt-4 grid grid-cols-2 gap-3 text-sm">
            <div>
              <dt className="text-[#747963] dark:text-[#8B97B5]">Resolved Cases</dt>
              <dd className="text-xl font-bold">{snapshot.disputeQuality30d.resolvedCount}</dd>
            </div>
            <div>
              <dt className="text-[#747963] dark:text-[#8B97B5]">Avg Resolution</dt>
              <dd className="text-xl font-bold">
                {snapshot.disputeQuality30d.avgResolutionHours === null
                  ? "N/A"
                  : `${snapshot.disputeQuality30d.avgResolutionHours}h`}
              </dd>
            </div>
            <div>
              <dt className="text-[#747963] dark:text-[#8B97B5]">P90 Resolution</dt>
              <dd className="text-xl font-bold">
                {snapshot.disputeQuality30d.p90ResolutionHours === null
                  ? "N/A"
                  : `${snapshot.disputeQuality30d.p90ResolutionHours}h`}
              </dd>
            </div>
            <div>
              <dt className="text-[#747963] dark:text-[#8B97B5]">Avg Evidence Score</dt>
              <dd className="text-xl font-bold">
                {snapshot.disputeQuality30d.avgEvidenceScore === null
                  ? "N/A"
                  : `${snapshot.disputeQuality30d.avgEvidenceScore.toFixed(1)}%`}
              </dd>
            </div>
            <div>
              <dt className="text-[#747963] dark:text-[#8B97B5]">Repeat Disputer Rate</dt>
              <dd className="text-xl font-bold">{pct(snapshot.disputeQuality30d.repeatDisputerRate)}</dd>
            </div>
            <div>
              <dt className="text-[#747963] dark:text-[#8B97B5]">High Risk Share</dt>
              <dd className="text-xl font-bold">{pct(snapshot.disputeQuality30d.highRiskShare)}</dd>
            </div>
          </dl>
        </div>

        <div className="rounded-2xl bg-white p-5 dark:bg-[#111A42]">
          <h2 className="text-lg font-bold">Operational Risk Flags</h2>
          <ul className="mt-4 space-y-3 text-sm">
            <li className="flex items-center justify-between rounded-xl bg-[#F2F4ED] p-3 dark:bg-[#0B1227]">
              <span>Failed webhooks (24h)</span>
              <span className="font-bold">{snapshot.failedWebhookEvents24h}</span>
            </li>
            <li className="flex items-center justify-between rounded-xl bg-[#F2F4ED] p-3 dark:bg-[#0B1227]">
              <span>Webhook backlog (&gt;15m)</span>
              <span className="font-bold">{snapshot.receivedWebhookBacklog15m}</span>
            </li>
            <li className="flex items-center justify-between rounded-xl bg-[#F2F4ED] p-3 dark:bg-[#0B1227]">
              <span>Open disputes</span>
              <span className="font-bold">{snapshot.openDisputes}</span>
            </li>
            <li className="flex items-center justify-between rounded-xl bg-[#F2F4ED] p-3 dark:bg-[#0B1227]">
              <span>Refunded escrows</span>
              <span className="font-bold">{snapshot.refundedEscrows}</span>
            </li>
          </ul>
          <p className="mt-4 text-xs text-[#747963] dark:text-[#8B97B5]">
            As of {new Date(snapshot.asOfIso).toLocaleString()}
          </p>
        </div>
      </section>
    </RoleScopedAdminShell>
  );
}
