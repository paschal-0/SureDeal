import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { AdminInvitationStatus } from "@prisma/client";
import { ArrowLeft, Clock3, Mail, Shield } from "lucide-react";
import { invitationRoleLabel } from "@/lib/admin-invitations";
import { RoleScopedAdminShell } from "@/app/dashboard/admin/_components/role-shell";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { hasAdminPermission, hasAdminRole } from "@/lib/rbac";
import { InvitationActionsClient } from "../actions-client";

function formatDateTime(value: Date | null) {
  if (!value) return "N/A";
  return new Intl.DateTimeFormat("en-GB", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(value);
}

function statusClass(status: AdminInvitationStatus) {
  if (status === AdminInvitationStatus.PENDING) return "bg-[#C8F542]/20 text-[#566E00]";
  if (status === AdminInvitationStatus.ACCEPTED) return "bg-[#85FB9A]/35 text-[#007431]";
  if (status === AdminInvitationStatus.EXPIRED) return "bg-[#E1E3DD] text-[#747963]";
  return "bg-[#FFDAD6]/50 text-[#93000A]";
}

export default async function AdminInvitationDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const session = await auth();
  if (!session?.user?.id) redirect("/session-expired");
  if (!hasAdminRole(session.user.role)) redirect("/unauthorized");
  if (!hasAdminPermission(session.user.role, "MANAGE_INVITATIONS")) {
    redirect("/unauthorized");
  }

  const { id } = await params;
  const invitation = await db.adminInvitation.findUnique({
    where: { id },
    include: {
      invitedBy: { select: { id: true, name: true, email: true } },
      acceptedBy: { select: { id: true, name: true, email: true } },
      revokedBy: { select: { id: true, name: true, email: true } },
    },
  });

  if (!invitation) notFound();

  let invitationStatus = invitation.status;
  if (
    invitation.status === AdminInvitationStatus.PENDING &&
    invitation.expiresAt &&
    invitation.expiresAt <= new Date()
  ) {
    await db.adminInvitation.update({
      where: { id: invitation.id },
      data: { status: AdminInvitationStatus.EXPIRED },
    });
    invitationStatus = AdminInvitationStatus.EXPIRED;
  }

  const auditTrail = await db.adminAuditLog.findMany({
    where: { targetType: "admin_invitation", targetId: invitation.id },
    orderBy: { createdAt: "desc" },
    take: 15,
    include: {
      actor: { select: { id: true, name: true, email: true } },
    },
  });

  return (
    <RoleScopedAdminShell
      role={session.user.role}
      title="Invitation Detail"
      subtitle="Inspect invitation lifecycle, actor trail, and execute governance actions."
      activeHref="/dashboard/admin/invitations"
    >
      <div className="mx-auto w-full max-w-6xl p-6 md:p-8">
        <div className="mb-6">
          <Link
            href="/dashboard/admin/invitations"
            className="inline-flex items-center gap-2 rounded-full bg-[#F2F4ED] dark:bg-[#0B1227] px-4 py-2 text-sm font-bold text-[#191C18] dark:text-[#EFF2EB]"
          >
            <ArrowLeft className="h-4 w-4" />
            Back to Invitation Queue
          </Link>
        </div>

        <header className="mb-8 rounded-3xl bg-white dark:bg-[#111A42] dark:bg-[#121a2f] p-6 shadow-[0_20px_40px_rgba(25,28,24,0.06)]">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <h1 className="font-headline text-4xl font-extrabold tracking-tight">
                Invitation Detail
              </h1>
              <p className="mt-2 font-mono text-xs text-[#747963] dark:text-[#8B97B5]">
                Ref: {invitation.id}
              </p>
            </div>
            <span
              className={[
                "rounded-full px-3 py-1 text-xs font-bold uppercase tracking-[0.12em]",
                statusClass(invitationStatus),
              ].join(" ")}
            >
              {invitationStatus}
            </span>
          </div>
        </header>

        <section className="grid grid-cols-1 gap-6 md:grid-cols-2">
          <div className="rounded-3xl bg-white dark:bg-[#111A42] dark:bg-[#121a2f] p-6">
            <h2 className="mb-4 font-headline text-2xl font-bold">Invite Summary</h2>
            <div className="space-y-3 text-sm">
              <div className="flex items-start gap-2">
                <Mail className="mt-0.5 h-4 w-4 text-[#006C52]" />
                <div>
                  <p className="text-[#747963] dark:text-[#8B97B5]">Invitee Email</p>
                  <p className="font-semibold">{invitation.inviteeEmail}</p>
                </div>
              </div>
              <div className="flex items-start gap-2">
                <Shield className="mt-0.5 h-4 w-4 text-[#006C52]" />
                <div>
                  <p className="text-[#747963] dark:text-[#8B97B5]">Target Role</p>
                  <p className="font-semibold">{invitationRoleLabel(invitation.targetRole)}</p>
                </div>
              </div>
              <div className="flex items-start gap-2">
                <Clock3 className="mt-0.5 h-4 w-4 text-[#006C52]" />
                <div>
                  <p className="text-[#747963] dark:text-[#8B97B5]">Last Sent</p>
                  <p className="font-semibold">{formatDateTime(invitation.lastSentAt)}</p>
                </div>
              </div>
              <p>
                <span className="text-[#747963] dark:text-[#8B97B5]">Expires:</span>{" "}
                <span className="font-semibold">{formatDateTime(invitation.expiresAt)}</span>
              </p>
              <p>
                <span className="text-[#747963] dark:text-[#8B97B5]">Send Count:</span>{" "}
                <span className="font-semibold">{invitation.sendCount}</span>
              </p>
              <p>
                <span className="text-[#747963] dark:text-[#8B97B5]">Invited By:</span>{" "}
                <span className="font-semibold">
                  {invitation.invitedBy.name || invitation.invitedBy.email}
                </span>
              </p>
              <p>
                <span className="text-[#747963] dark:text-[#8B97B5]">Accepted By:</span>{" "}
                <span className="font-semibold">
                  {invitation.acceptedBy
                    ? invitation.acceptedBy.name || invitation.acceptedBy.email
                    : "Not accepted"}
                </span>
              </p>
              <p>
                <span className="text-[#747963] dark:text-[#8B97B5]">Revoked By:</span>{" "}
                <span className="font-semibold">
                  {invitation.revokedBy
                    ? invitation.revokedBy.name || invitation.revokedBy.email
                    : "Not revoked"}
                </span>
              </p>
              {invitation.message ? (
                <p>
                  <span className="text-[#747963] dark:text-[#8B97B5]">Message:</span>{" "}
                  <span className="font-semibold">{invitation.message}</span>
                </p>
              ) : null}
            </div>
            <div className="mt-5 border-t border-[#E1E3DD] pt-4">
              <InvitationActionsClient
                invitationId={invitation.id}
                status={invitation.status}
              />
            </div>
          </div>

          <div className="rounded-3xl bg-white dark:bg-[#111A42] dark:bg-[#121a2f] p-6">
            <h2 className="mb-4 font-headline text-2xl font-bold">Audit Trail</h2>
            {auditTrail.length === 0 ? (
              <p className="text-sm text-[#747963] dark:text-[#8B97B5]">
                No audit events found for this invitation yet.
              </p>
            ) : (
              <ul className="space-y-3">
                {auditTrail.map((entry) => (
                  <li
                    key={entry.id}
                    className="rounded-2xl bg-[#F2F4ED] dark:bg-[#0B1227] p-3 text-sm"
                  >
                    <p className="font-semibold">{entry.action}</p>
                    <p className="text-xs text-[#747963] dark:text-[#8B97B5]">
                      {formatDateTime(entry.createdAt)} by{" "}
                      {entry.actor ? entry.actor.name || entry.actor.email : "System"}
                    </p>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </section>
      </div>
    </RoleScopedAdminShell>
  );
}
