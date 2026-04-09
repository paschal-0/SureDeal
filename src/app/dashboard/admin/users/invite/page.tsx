import Link from "next/link";
import { redirect } from "next/navigation";
import { AdminInvitationStatus } from "@prisma/client";
import { Bell, Fingerprint, HelpCircle, KeyRound, Settings, ShieldCheck, Users2 } from "lucide-react";
import { EmptyStateCard } from "@/app/_components/empty-states";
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
    <div className="flex min-h-screen bg-[#F8FAF3] dark:bg-[#050813] dark:bg-[#0B1020] text-[#191C18] dark:text-[#EFF2EB]">
      <aside className="fixed left-0 top-0 z-40 hidden h-screen w-72 flex-col gap-2 bg-[#F2F4ED] dark:bg-[#0B1227] dark:bg-[#11192B] py-8 md:flex">
        <div className="mb-8 px-8">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-full bg-gradient-to-r from-[#C8F542] to-[#3ECFA5] text-[#161F00]">
              <Fingerprint className="h-5 w-5" />
            </div>
            <div>
              <h1 className="font-headline text-3xl font-bold text-[#191C18] dark:text-[#EFF2EB]">SureDeal</h1>
              <p className="text-[10px] font-bold uppercase tracking-[0.2em] text-[#747963] dark:text-[#8B97B5]">Admin Console</p>
            </div>
          </div>
        </div>

        <nav className="flex-1 space-y-1">
          <Link href="/dashboard/admin/users" className="mx-4 flex items-center gap-3 rounded-full px-4 py-3 text-[#191C18] dark:text-[#EFF2EB]/70">
            <Fingerprint className="h-4 w-4" />
            <span className="font-medium">Identity Hub</span>
          </Link>
          <span className="mx-4 flex items-center gap-3 rounded-full bg-[#C8F542] px-4 py-3 font-bold text-[#191C18] dark:text-[#EFF2EB]">
            <ShieldCheck className="h-4 w-4" />
            <span>Access Control</span>
          </span>
          <span className="mx-4 flex items-center gap-3 rounded-full px-4 py-3 text-[#191C18] dark:text-[#EFF2EB]/70">
            <Users2 className="h-4 w-4" />
            <span className="font-medium">Security Groups</span>
          </span>
          <span className="mx-4 flex items-center gap-3 rounded-full px-4 py-3 text-[#191C18] dark:text-[#EFF2EB]/70">
            <KeyRound className="h-4 w-4" />
            <span className="font-medium">API Keys</span>
          </span>
          <Link href="/dashboard/admin/operations" className="mx-4 flex items-center gap-3 rounded-full px-4 py-3 text-[#191C18] dark:text-[#EFF2EB]/70">
            <Settings className="h-4 w-4" />
            <span className="font-medium">System Health</span>
          </Link>
        </nav>

        <div className="mt-auto space-y-1 border-t border-[#C4C9AF] dark:border-[#2A3550]/15 dark:border-[#2A3550] px-4 pt-6">
          <span className="flex items-center gap-3 rounded-full px-4 py-3 text-[#191C18] dark:text-[#EFF2EB]/70">
            <HelpCircle className="h-4 w-4" />
            <span className="font-medium">Support</span>
          </span>
          <span className="flex items-center gap-3 rounded-full px-4 py-3 text-[#191C18] dark:text-[#EFF2EB]/70">
            <span className="font-medium">Documentation</span>
          </span>
          <div className="mt-4 px-4">
            <Link
              href="/dashboard/admin/users/invite"
              className="flex w-full items-center justify-center gap-2 rounded-full bg-[#191C18] px-4 py-3 font-bold text-white"
            >
              Invite Admin
            </Link>
          </div>
        </div>
      </aside>

      <main className="flex min-h-screen flex-1 flex-col md:ml-72">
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
      </main>
    </div>
  );
}


