import { Prisma, RiskReviewCaseStatus } from "@prisma/client";
import { redirect } from "next/navigation";
import { RoleScopedAdminShell } from "@/app/dashboard/admin/_components/role-shell";
import { RiskReviewActions } from "@/app/dashboard/admin/risk/reviews/actions-client";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { hasAdminPermission } from "@/lib/rbac";

const OPEN_STATUSES: RiskReviewCaseStatus[] = [
  "OPEN",
  "ACKNOWLEDGED",
  "STEP_UP_REQUIRED",
  "TEMP_BLOCKED",
];

function statusTone(status: RiskReviewCaseStatus) {
  if (status === "TEMP_BLOCKED") return "bg-[#FFDAD6] text-[#93000A]";
  if (status === "STEP_UP_REQUIRED") return "bg-[#C8F542] text-[#566E00]";
  if (status === "ACKNOWLEDGED") return "bg-[#E7E9E2] text-[#444935]";
  if (status === "APPROVED") return "bg-[#73FCCF] text-[#00513D]";
  if (status === "REJECTED") return "bg-[#111A42] text-[#EFF2EB]";
  return "bg-[#FFE0B2] text-[#9A4D00]";
}

export default async function AdminRiskReviewInboxPage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string }>;
}) {
  const session = await auth();
  if (!session?.user?.id) redirect("/session-expired");
  const role = session.user.role;
  if (!role) redirect("/unauthorized");
  if (!hasAdminPermission(role, "DISPUTE_MANAGE")) redirect("/unauthorized");

  const params = await searchParams;
  const where: Prisma.RiskReviewCaseWhereInput =
    params.status === "all"
      ? {}
      : params.status === "resolved"
        ? { status: { in: ["APPROVED", "REJECTED"] } }
        : { status: { in: OPEN_STATUSES } };

  const reviewCases = await db.riskReviewCase.findMany({
    where,
    orderBy: [{ score: "desc" }, { createdAt: "desc" }],
    take: 120,
  });

  const subjectUserIds = [...new Set(reviewCases.map((item) => item.subjectUserId))];
  const users = await db.user.findMany({
    where: { id: { in: subjectUserIds } },
    select: { id: true, name: true, email: true },
  });
  const userMap = new Map(users.map((user) => [user.id, user]));

  return (
    <RoleScopedAdminShell
      role={role}
      title="Risk Review Inbox"
      subtitle="Deterministic risk-rule outcomes awaiting trust/admin adjudication."
      activeHref="/dashboard/admin/risk/reviews"
      tabs={[
        { label: "Open", href: "/dashboard/admin/risk/reviews" },
        { label: "All", href: "/dashboard/admin/risk/reviews?status=all", active: params.status === "all" },
        {
          label: "Resolved",
          href: "/dashboard/admin/risk/reviews?status=resolved",
          active: params.status === "resolved",
        },
      ]}
    >
      <section className="rounded-2xl bg-white p-5 dark:bg-[#111A42]">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="text-[#747963] dark:text-[#8B97B5]">
                <th className="py-2">Subject</th>
                <th className="py-2">Event</th>
                <th className="py-2">Score</th>
                <th className="py-2">Status</th>
                <th className="py-2">Summary</th>
                <th className="py-2 text-right">Actions</th>
              </tr>
            </thead>
            <tbody>
              {reviewCases.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-6 text-[#747963] dark:text-[#8B97B5]">
                    No risk review cases found.
                  </td>
                </tr>
              ) : (
                reviewCases.map((item) => {
                  const user = userMap.get(item.subjectUserId);
                  return (
                    <tr key={item.id} className="border-t border-[#E1E3DD] align-top dark:border-[#1B2540]">
                      <td className="py-3 pr-3">
                        <p className="font-semibold">{user?.name || user?.email || item.subjectUserId}</p>
                        <p className="text-xs text-[#747963] dark:text-[#8B97B5]">{item.subjectUserId.slice(0, 10)}</p>
                      </td>
                      <td className="py-3 text-xs font-semibold">{item.event}</td>
                      <td className="py-3 font-mono text-xs">{item.score}</td>
                      <td className="py-3">
                        <span className={`rounded-full px-2.5 py-1 text-[10px] font-bold uppercase ${statusTone(item.status)}`}>
                          {item.status}
                        </span>
                      </td>
                      <td className="max-w-md py-3 text-xs text-[#444935] dark:text-[#9EA8CC]">{item.summary}</td>
                      <td className="py-3 text-right">
                        <RiskReviewActions caseId={item.id} />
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
