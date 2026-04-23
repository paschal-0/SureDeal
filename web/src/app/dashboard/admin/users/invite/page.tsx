import Link from "next/link";
import { redirect } from "next/navigation";
import { AdminInvitationStatus } from "@prisma/client";
import { Bell, Settings } from "lucide-react";
import { EmptyStateCard } from "@/app/_components/empty-states";
import { RoleScopedAdminShell } from "@/app/dashboard/admin/_components/role-shell";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { ADMIN_ROLES, hasAdminPermission, hasAdminRole } from "@/lib/rbac";
import { InviteComposerClient } from "./invite-composer-client";

export default async function AdminInviteComposerPage() {
  const session = await auth();
  if (!session?.user?.id) redirect("/session-expired");
  if (!hasAdminRole(session.user.role)) redirect("/unauthorized");

  const canManageInvitations = hasAdminPermission(
    session.user.role,
    "MANAGE_INVITATIONS"
  );

  const existingAdminRecipients = await db.user.findMany({
    where: { role: { in: [...ADMIN_ROLES] } },
    select: { email: true, role: true },
    orderBy: { createdAt: "desc" },
  });
  const pendingInviteRecipients = await db.adminInvitation.findMany({
    where: {
      status: AdminInvitationStatus.PENDING,
      OR: [{ expiresAt: null }, { expiresAt: { gt: new Date() } }],
    },
    select: { inviteeEmail: true, targetRole: true },
    orderBy: { createdAt: "desc" },
  });
  const combinedRecipients = [
    ...existingAdminRecipients,
    ...pendingInviteRecipients.map((invite) => ({
      email: invite.inviteeEmail,
      role: invite.targetRole,
    })),
  ];

  return (
    <RoleScopedAdminShell
      role={session.user.role}
      title="Invite Admin"
      subtitle="Provision secure access with scoped role assignments and controlled onboarding."
      activeHref="/dashboard/admin/users/invite"
    >
      <div className="flex min-h-screen flex-1 flex-col">
        <header className="sticky top-0 z-50 flex w-full items-center justify-between bg-[#F8FAF3] dark:bg-[#050813] dark:bg-[#0B1020]/70 px-8 py-4 backdrop-blur-2xl">
          <div className="flex items-center gap-8">
            <span className="font-headline text-4xl font-bold tracking-tight">SureDeal</span>
            <nav className="hidden items-center gap-6 lg:flex">
              <Link href="/dashboard/admin/users" className="font-medium text-[#191C18] dark:text-[#EFF2EB]/60">
                Directory
              </Link>
              <span className="border-b-2 border-[#C8F542] pb-1 font-semibold text-[#191C18] dark:text-[#EFF2EB]">Roles</span>
              <span className="font-medium text-[#191C18] dark:text-[#EFF2EB]/60">Policies</span>
              <Link href="/dashboard/admin/audit" className="font-medium text-[#191C18] dark:text-[#EFF2EB]/60">
                Audit Logs
              </Link>
            </nav>
          </div>

          <div className="flex items-center gap-4">
            <Bell className="h-5 w-5 text-[#444935] dark:text-[#9EA8CC] dark:text-[#AAB3C8]" />
            <Settings className="h-5 w-5 text-[#444935] dark:text-[#9EA8CC] dark:text-[#AAB3C8]" />
            <div className="h-10 w-10 rounded-full border-2 border-[#C8F542] bg-[#E7E9E2] dark:bg-[#171F3D]" />
          </div>
        </header>

        <div className="mx-auto flex w-full max-w-6xl flex-1 flex-col p-8 md:p-12">
          <div className="mb-12 flex flex-col justify-between gap-6 md:flex-row md:items-end">
            <div className="max-w-2xl">
              <div className="mb-4 flex items-center gap-2">
                <span className="rounded-full bg-[#85FB9A] px-3 py-1 text-xs font-bold uppercase tracking-[0.16em] text-[#007431]">
                  Admin Invitation
                </span>
              </div>
              <h2 className="font-headline text-6xl font-extrabold leading-tight tracking-tight">
                Delegate <span className="text-[#4F6600]">Confidence.</span>
              </h2>
              <p className="mt-4 max-w-xl text-lg text-[#444935] dark:text-[#9EA8CC] dark:text-[#AAB3C8]">
                Provision secure access to the vault. Select precision roles to maintain institutional integrity and operational oversight.
              </p>
            </div>
            <Link href="/dashboard/admin/users" className="rounded-full bg-[#F2F4ED] dark:bg-[#0B1227] dark:bg-[#11192B] px-6 py-3 font-semibold text-[#191C18] dark:text-[#EFF2EB]">
              Cancel
            </Link>
          </div>

          {!canManageInvitations ? (
            <EmptyStateCard
              variant="no-permission"
              title="No permission to invite admins"
              description="Your account can view IAM settings but cannot send invitations."
              primaryAction={{ label: "Back to User Directory", href: "/dashboard/admin/users" }}
              secondaryAction={{ label: "Open Allowed Area", href: "/dashboard/admin/operations" }}
            />
          ) : (
            <InviteComposerClient
              canManageRoles={canManageInvitations}
              existingAdminRecipients={combinedRecipients}
            />
          )}
        </div>

        <footer className="border-t border-[#C4C9AF] dark:border-[#2A3550]/10 dark:border-[#2A3550] px-8 py-8">
          <div className="mx-auto flex w-full max-w-6xl flex-col items-center justify-between gap-4 opacity-45 md:flex-row">
            <div className="flex items-center gap-8 font-mono text-xs">
              <span>VERSION 2.0.4-STABLE</span>
              <span>ENCRYPTION: AES-256</span>
            </div>
            <p className="font-headline text-xs font-bold uppercase tracking-[0.2em]">SureDeal Institutional Infrastructure</p>
          </div>
        </footer>
      </div>
    </RoleScopedAdminShell>
  );
}


