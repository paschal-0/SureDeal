import { redirect } from "next/navigation";
import { DisputeStatus } from "@prisma/client";
import { RoleScopedAdminShell } from "@/app/dashboard/admin/_components/role-shell";
import { TrustAssignmentBoardClient } from "@/app/dashboard/admin/trust/assignment/board-client";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { hasAdminPermission } from "@/lib/rbac";
import { formatCurrency } from "@/lib/utils";

const OPEN_STATUSES: DisputeStatus[] = ["OPEN", "UNDER_REVIEW", "EVIDENCE_REQUESTED", "ESCALATED"];

function getSlaDueLabel(dispute: {
  status: DisputeStatus;
  firstResponseDueAt: Date | null;
  evidenceDueAt: Date | null;
  resolutionDueAt: Date | null;
}) {
  const dueAt =
    dispute.status === "OPEN"
      ? dispute.firstResponseDueAt || dispute.resolutionDueAt
      : dispute.status === "EVIDENCE_REQUESTED"
        ? dispute.evidenceDueAt || dispute.resolutionDueAt
        : dispute.resolutionDueAt;
  if (!dueAt) return "N/A";
  const hours = Math.round((dueAt.getTime() - Date.now()) / (60 * 60 * 1000));
  if (hours <= 0) return `${Math.abs(hours)}h overdue`;
  return `${hours}h left`;
}

function getAgeLabel(createdAt: Date) {
  const hours = Math.max(0, Math.floor((Date.now() - createdAt.getTime()) / (60 * 60 * 1000)));
  if (hours < 24) return `${hours}h`;
  return `${Math.floor(hours / 24)}d`;
}

export default async function TrustAssignmentBoardPage() {
  const session = await auth();
  if (!session?.user?.id) redirect("/session-expired");
  const role = session.user.role;
  if (!role) redirect("/unauthorized");
  if (!hasAdminPermission(role, "DISPUTE_MANAGE")) redirect("/unauthorized");

  const [disputes, admins] = await Promise.all([
    db.dispute.findMany({
      where: { status: { in: OPEN_STATUSES } },
      include: {
        escrow: { select: { title: true, amount: true, currency: true } },
        assignedAdmin: { select: { id: true, name: true, email: true } },
      },
      orderBy: [{ priority: "desc" }, { riskScore: "desc" }, { createdAt: "asc" }],
      take: 200,
    }),
    db.user.findMany({
      where: {
        role: { in: ["TRUST_ADMIN", "SUPER_ADMIN", "ADMIN"] },
        accountState: "ACTIVE",
      },
      select: {
        id: true,
        name: true,
        email: true,
        role: true,
      },
      orderBy: [{ role: "asc" }, { createdAt: "asc" }],
    }),
  ]);

  const tabs = [
    { label: "Trust Command", href: "/dashboard/admin/trust" },
    { label: "Assignment Board", active: true },
    { label: "High-Risk Queue", href: "/dashboard/admin/trust/high-risk" },
    { label: "SLA & Quality", href: "/dashboard/admin/trust/quality" },
  ];

  const rows = disputes.map((dispute) => ({
    id: dispute.id,
    escrowTitle: dispute.escrow.title,
    status: dispute.status.replaceAll("_", " "),
    priority: dispute.priority,
    escalationLevel: dispute.escalationLevel.replaceAll("_", " "),
    reviewState: dispute.reviewState.replaceAll("_", " "),
    assignedAdminId: dispute.assignedAdminId,
    assignedAdminLabel: dispute.assignedAdmin
      ? dispute.assignedAdmin.name || dispute.assignedAdmin.email
      : "Unassigned",
    amountLabel: formatCurrency(dispute.escrow.amount, dispute.escrow.currency),
    reasonLabel: dispute.reason.replaceAll("_", " "),
    riskLabel: `${dispute.riskLevel} (${dispute.riskScore}/100)`,
    slaDueLabel: getSlaDueLabel(dispute),
    ageLabel: getAgeLabel(dispute.createdAt),
  }));

  const adminOptions = admins.map((admin) => ({
    id: admin.id,
    label: `${admin.name || admin.email} (${admin.role.replaceAll("_", " ")})`,
    role: admin.role,
  }));

  return (
    <RoleScopedAdminShell
      role={role}
      title="Trust Assignment Board"
      subtitle="Case ownership, SLA accountability, and escalation routing for dispute/KYC/risk operations."
      activeHref="/dashboard/admin/trust/assignment"
      tabs={tabs}
    >
      <TrustAssignmentBoardClient
        currentAdminId={session.user.id}
        admins={adminOptions}
        rows={rows}
      />
    </RoleScopedAdminShell>
  );
}
