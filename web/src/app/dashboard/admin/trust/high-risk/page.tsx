import { redirect } from "next/navigation";
import { DisputeStatus } from "@prisma/client";
import { RoleScopedAdminShell } from "@/app/dashboard/admin/_components/role-shell";
import { HighRiskQueueClient } from "@/app/dashboard/admin/trust/high-risk/queue-client";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { hasAdminPermission } from "@/lib/rbac";
import { formatCurrency } from "@/lib/utils";

const OPEN_STATUSES: DisputeStatus[] = ["OPEN", "UNDER_REVIEW", "EVIDENCE_REQUESTED", "ESCALATED"];
const HIGH_AMOUNT_KOBO = BigInt(100_000_000);

export default async function TrustHighRiskQueuePage() {
  const session = await auth();
  if (!session?.user?.id) redirect("/session-expired");
  const role = session.user.role;
  if (!role) redirect("/unauthorized");
  if (!hasAdminPermission(role, "DISPUTE_MANAGE")) redirect("/unauthorized");

  const disputes = await db.dispute.findMany({
    where: { status: { in: OPEN_STATUSES } },
    include: {
      escrow: { select: { title: true, amount: true, currency: true } },
    },
    orderBy: [{ priority: "desc" }, { riskScore: "desc" }, { updatedAt: "asc" }],
    take: 400,
  });

  const openerIds = [...new Set(disputes.map((dispute) => dispute.openedById))];
  const disputeCountsByOpener = openerIds.length
    ? await db.dispute.groupBy({
        by: ["openedById"],
        where: { openedById: { in: openerIds } },
        _count: { _all: true },
      })
    : [];
  const openerCountMap = new Map(
    disputeCountsByOpener.map((row) => [row.openedById, row._count._all])
  );

  const queueRows = disputes
    .filter((dispute) => {
      const repeatDisputes = (openerCountMap.get(dispute.openedById) || 0) >= 3;
      return (
        dispute.riskScore >= 70 ||
        dispute.reopenedCount > 0 ||
        dispute.requiresSecondaryReview ||
        dispute.escrow.amount >= HIGH_AMOUNT_KOBO ||
        repeatDisputes ||
        dispute.escalationLevel === "L2" ||
        dispute.escalationLevel === "LEGAL_OPS"
      );
    })
    .map((dispute) => ({
      id: dispute.id,
      caseLabel: `#${dispute.id.slice(0, 8)} | ${dispute.escrow.title}`,
      amountLabel: formatCurrency(dispute.escrow.amount, dispute.escrow.currency),
      priority: dispute.priority,
      reviewState: dispute.reviewState.replaceAll("_", " "),
      escalationLevel: dispute.escalationLevel.replaceAll("_", " "),
      reasonLabel: dispute.reason.replaceAll("_", " "),
      riskLabel: `${dispute.riskLevel} (${dispute.riskScore}/100)`,
      reopenedCount: dispute.reopenedCount,
      requiresSecondaryReview: dispute.requiresSecondaryReview,
      checklistCompleted: Boolean(dispute.checklistCompletedAt),
      secondaryDecision: dispute.secondaryReviewDecision,
    }));

  const tabs = [
    { label: "Trust Command", href: "/dashboard/admin/trust" },
    { label: "Assignment Board", href: "/dashboard/admin/trust/assignment" },
    { label: "High-Risk Queue", active: true },
    { label: "SLA & Quality", href: "/dashboard/admin/trust/quality" },
  ];

  return (
    <RoleScopedAdminShell
      role={role}
      title="High-Risk + Reopened Queue"
      subtitle="Deterministic queue for reopened, high-value, fraud-prone, and evidence-conflict dispute cases."
      activeHref="/dashboard/admin/trust/high-risk"
      tabs={tabs}
    >
      <HighRiskQueueClient rows={queueRows} />
    </RoleScopedAdminShell>
  );
}
