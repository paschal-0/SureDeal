import Link from "next/link";
import { KycStatus } from "@prisma/client";
import { redirect } from "next/navigation";
import { RoleScopedAdminShell } from "@/app/dashboard/admin/_components/role-shell";
import { auth } from "@/lib/auth";
import { getKycTierLimitNgn, getSanctionsBlocklist } from "@/lib/compliance";
import { db } from "@/lib/db";
import { hasAdminPermission } from "@/lib/rbac";

export default async function AdminComplianceReportPage() {
  const session = await auth();
  if (!session?.user?.id) redirect("/session-expired");
  const role = session.user.role;
  if (!role) redirect("/unauthorized");
  if (!hasAdminPermission(role, "AUDIT_READ")) redirect("/unauthorized");

  const [noneKyc, pendingKyc, verifiedKyc, rejectedKyc, totalEscrows, openRiskCases, openIncidents] =
    await Promise.all([
      db.user.count({ where: { kycStatus: "NONE" } }),
      db.user.count({ where: { kycStatus: "PENDING" } }),
      db.user.count({ where: { kycStatus: "VERIFIED" } }),
      db.user.count({ where: { kycStatus: "REJECTED" } }),
      db.escrow.count(),
      db.riskReviewCase.count({ where: { status: { in: ["OPEN", "ACKNOWLEDGED", "STEP_UP_REQUIRED", "TEMP_BLOCKED"] } } }),
      db.opsIncident.count({ where: { status: { in: ["OPEN", "ACKNOWLEDGED", "ASSIGNED", "ESCALATED"] } } }),
    ]);

  const blocklist = getSanctionsBlocklist();
  const kycLimits = ["NONE", "PENDING", "VERIFIED", "REJECTED"].map((status) => ({
    status,
    limitNgn: getKycTierLimitNgn(status as KycStatus),
  }));

  return (
    <RoleScopedAdminShell
      role={role}
      title="Compliance Report"
      subtitle="Policy posture snapshot for KYC distribution, sanctions controls, and trust/ops compliance queues."
      activeHref="/dashboard/admin/compliance/report"
      tabs={[
        { label: "Compliance", active: true },
        { label: "Audit Logs", href: "/dashboard/admin/audit" },
        { label: "Risk Inbox", href: "/dashboard/admin/risk/reviews" },
        { label: "Incidents", href: "/dashboard/admin/incidents" },
      ]}
      topActions={
        <div className="flex items-center gap-2">
          <Link
            href="/dashboard/admin/compliance/report/governance"
            className="rounded-full bg-[#E7E9E2] px-4 py-2 text-xs font-bold uppercase tracking-[0.12em] text-[#444935] dark:bg-[#171F3D] dark:text-[#9EA8CC]"
          >
            Governance Extract
          </Link>
          <Link
            href="/api/admin/compliance/report"
            className="rounded-full bg-[#E7E9E2] px-4 py-2 text-xs font-bold uppercase tracking-[0.12em] text-[#444935] dark:bg-[#171F3D] dark:text-[#9EA8CC]"
          >
            JSON
          </Link>
          <Link
            href="/api/admin/compliance/report?format=csv"
            className="rounded-full bg-[#C8F542] px-4 py-2 text-xs font-bold uppercase tracking-[0.12em] text-[#566E00]"
          >
            Download CSV
          </Link>
        </div>
      }
    >
      <section className="grid grid-cols-1 gap-4 md:grid-cols-4">
        <div className="rounded-2xl bg-white p-5 dark:bg-[#111A42]">
          <p className="text-xs font-bold uppercase tracking-[0.16em] text-[#747963] dark:text-[#8B97B5]">KYC None</p>
          <p className="mt-2 text-4xl font-black">{noneKyc}</p>
        </div>
        <div className="rounded-2xl bg-white p-5 dark:bg-[#111A42]">
          <p className="text-xs font-bold uppercase tracking-[0.16em] text-[#747963] dark:text-[#8B97B5]">KYC Pending</p>
          <p className="mt-2 text-4xl font-black text-[#9A4D00]">{pendingKyc}</p>
        </div>
        <div className="rounded-2xl bg-white p-5 dark:bg-[#111A42]">
          <p className="text-xs font-bold uppercase tracking-[0.16em] text-[#747963] dark:text-[#8B97B5]">KYC Verified</p>
          <p className="mt-2 text-4xl font-black text-[#006E2D]">{verifiedKyc}</p>
        </div>
        <div className="rounded-2xl bg-white p-5 dark:bg-[#111A42]">
          <p className="text-xs font-bold uppercase tracking-[0.16em] text-[#747963] dark:text-[#8B97B5]">KYC Rejected</p>
          <p className="mt-2 text-4xl font-black text-[#BA1A1A]">{rejectedKyc}</p>
        </div>
      </section>

      <section className="mt-6 grid grid-cols-1 gap-4 lg:grid-cols-2">
        <div className="rounded-2xl bg-white p-5 dark:bg-[#111A42]">
          <h2 className="text-lg font-bold">Tier Limits</h2>
          <table className="mt-4 w-full text-left text-sm">
            <thead>
              <tr className="text-[#747963] dark:text-[#8B97B5]">
                <th className="py-2">KYC Tier</th>
                <th className="py-2 text-right">Max Escrow (NGN)</th>
              </tr>
            </thead>
            <tbody>
              {kycLimits.map((tier) => (
                <tr key={tier.status} className="border-t border-[#E1E3DD] dark:border-[#1B2540]">
                  <td className="py-2 font-semibold">{tier.status}</td>
                  <td className="py-2 text-right font-mono">{tier.limitNgn.toLocaleString()}</td>
                </tr>
              ))}
            </tbody>
          </table>

          <p className="mt-4 text-xs text-[#747963] dark:text-[#8B97B5]">
            Sanctions blocklist entries: {blocklist.blockedEmails.size} emails, {blocklist.blockedDomains.size} domains.
          </p>
        </div>

        <div className="rounded-2xl bg-white p-5 dark:bg-[#111A42]">
          <h2 className="text-lg font-bold">Compliance Queues</h2>
          <ul className="mt-4 space-y-3 text-sm">
            <li className="flex items-center justify-between rounded-xl bg-[#F2F4ED] p-3 dark:bg-[#0B1227]">
              <span>Total escrows</span>
              <span className="font-bold">{totalEscrows}</span>
            </li>
            <li className="flex items-center justify-between rounded-xl bg-[#F2F4ED] p-3 dark:bg-[#0B1227]">
              <span>Open risk review cases</span>
              <span className="font-bold">{openRiskCases}</span>
            </li>
            <li className="flex items-center justify-between rounded-xl bg-[#F2F4ED] p-3 dark:bg-[#0B1227]">
              <span>Open incidents</span>
              <span className="font-bold">{openIncidents}</span>
            </li>
          </ul>

          <div className="mt-5 flex flex-wrap gap-2">
            <Link
              href="/dashboard/admin/risk/reviews"
              className="rounded-full bg-[#E7E9E2] px-3 py-1.5 text-xs font-bold uppercase tracking-[0.1em] text-[#444935] dark:bg-[#171F3D] dark:text-[#9EA8CC]"
            >
              Open Risk Inbox
            </Link>
            <Link
              href="/dashboard/admin/incidents"
              className="rounded-full bg-[#E7E9E2] px-3 py-1.5 text-xs font-bold uppercase tracking-[0.1em] text-[#444935] dark:bg-[#171F3D] dark:text-[#9EA8CC]"
            >
              Open Incidents
            </Link>
          </div>
        </div>
      </section>
    </RoleScopedAdminShell>
  );
}
