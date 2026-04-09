import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { AccountState, EscrowStatus, KycStatus, SecurityReviewStatus, UserRole } from "@prisma/client";
import {
  ArrowLeft,
  Bell,
  CircleAlert,
  FileText,
  Fingerprint,
  MailCheck,
  Settings,
  ShieldCheck,
  Smartphone,
} from "lucide-react";
import { AccessControlClient } from "./access-control-client";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { formatCurrency } from "@/lib/utils";
import { hasAdminPermission, hasAdminRole } from "@/lib/rbac";

function formatDate(value: Date) {
  return new Intl.DateTimeFormat("en-GB", {
    year: "numeric",
    month: "short",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(value);
}

function roleLabel(role: UserRole) {
  switch (role) {
    case UserRole.BUYER:
      return "Standard Merchant";
    case UserRole.SELLER:
      return "Standard Seller";
    case UserRole.TRUST_ADMIN:
      return "Verified Enterprise";
    case UserRole.OPS_ADMIN:
      return "Platform Moderator";
    case UserRole.SUPER_ADMIN:
      return "Internal Administrator";
    case UserRole.ADMIN:
      return "Internal Administrator (Legacy)";
    default:
      return role;
  }
}

function riskLabel(kycStatus: KycStatus) {
  if (kycStatus === KycStatus.REJECTED) return { label: "High", className: "text-[#BA1A1A]" };
  if (kycStatus === KycStatus.PENDING) return { label: "Medium", className: "text-[#747963] dark:text-[#8B97B5]" };
  return { label: "Low", className: "text-[#006E2D]" };
}

function computeConfidence(kycStatus: KycStatus, emailVerified: boolean, activeSessions: number) {
  let score = 72;
  if (kycStatus === KycStatus.VERIFIED) score += 20;
  if (kycStatus === KycStatus.PENDING) score += 8;
  if (kycStatus === KycStatus.REJECTED) score -= 18;
  if (emailVerified) score += 4;
  if (activeSessions > 0) score += 3;
  return Math.max(35, Math.min(99, score));
}

export default async function AdminUserAccessControlPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const session = await auth();
  if (!session?.user?.id) redirect("/session-expired");
  if (!hasAdminRole(session.user.role)) redirect("/unauthorized");

  const canManageRoles = hasAdminPermission(session.user.role, "MANAGE_USER_ROLES");
  const canManageState = hasAdminPermission(session.user.role, "MANAGE_USER_STATE");
  const { id } = await params;
  const now = new Date();

  const user = await db.user.findUnique({
    where: { id },
    select: {
      id: true,
      name: true,
      email: true,
      image: true,
      phone: true,
      role: true,
      accountState: true,
      kycStatus: true,
      emailVerified: true,
      bvn: true,
      createdAt: true,
      updatedAt: true,
      lastLoginAt: true,
      securityReviewStatus: true,
      securityReviewCompletedAt: true,
    },
  });

  if (!user) notFound();

  const [activeEscrows, disputeCount, txAggregate, activeSessions, latestSession, latestKycAudit] =
    await Promise.all([
      db.escrow.count({
        where: {
          OR: [{ buyerId: user.id }, { sellerId: user.id }],
          status: {
            in: [
              EscrowStatus.CREATED,
              EscrowStatus.AWAITING_PAYMENT,
              EscrowStatus.FUNDED,
              EscrowStatus.DELIVERED,
              EscrowStatus.COMPLETED,
              EscrowStatus.DISPUTED,
              EscrowStatus.RESOLVED_RELEASE,
              EscrowStatus.RESOLVED_REFUND,
            ],
          },
        },
      }),
      db.dispute.count({
        where: {
          OR: [{ openedById: user.id }, { escrow: { buyerId: user.id } }, { escrow: { sellerId: user.id } }],
        },
      }),
      db.transaction.aggregate({
        where: { userId: user.id },
        _sum: { amount: true },
        _count: { id: true },
      }),
      db.session.count({
        where: { userId: user.id, expires: { gt: now } },
      }),
      db.session.findFirst({
        where: { userId: user.id },
        orderBy: { expires: "desc" },
        select: { expires: true },
      }),
      db.adminAuditLog.findFirst({
        where: { targetId: user.id, action: "admin.kyc.update" },
        orderBy: { createdAt: "desc" },
        include: { actor: { select: { name: true } } },
      }),
    ]);

  const totalVolume = txAggregate._sum.amount ?? BigInt(0);
  const disputeRate = activeEscrows > 0 ? (disputeCount / activeEscrows) * 100 : 0;
  const confidence = computeConfidence(user.kycStatus, Boolean(user.emailVerified), activeSessions);
  const risk = riskLabel(user.kycStatus);

  const kycHistoryText = latestKycAudit
    ? `Last reviewed by ${latestKycAudit.actor?.name || "Admin"} on ${formatDate(latestKycAudit.createdAt)}.`
    : "No historical KYC review event found for this account yet.";

  const latestSessionText = user.lastLoginAt
    ? formatDate(user.lastLoginAt)
    : latestSession
      ? formatDate(latestSession.expires)
      : "No session recorded";

  return (
    <div className="min-h-screen bg-[#F8FAF3] dark:bg-[#050813] dark:bg-[#0B1020] text-[#191C18] dark:text-[#EFF2EB]">
      <aside className="fixed left-0 top-0 z-40 hidden h-screen w-72 flex-col bg-[#F2F4ED] dark:bg-[#0B1227] dark:bg-[#11192B] py-8 md:flex">
        <div className="mb-8 px-8">
          <h1 className="font-headline text-4xl font-bold">SureDeal</h1>
          <p className="text-xs font-semibold uppercase tracking-[0.16em] text-[#747963] dark:text-[#8B97B5]">Admin Console</p>
        </div>
        <nav className="flex-1 space-y-1">
          <Link href="/dashboard/admin/users" className="mx-4 flex items-center gap-3 rounded-full px-4 py-3 text-[#191C18] dark:text-[#EFF2EB]/70">
            <Fingerprint className="h-4 w-4" />
            Identity Hub
          </Link>
          <span className="mx-4 flex items-center gap-3 rounded-full bg-[#C8F542] px-4 py-3 font-bold text-[#566E00]">
            <ShieldCheck className="h-4 w-4" />
            Access Control
          </span>
          <Link href="/dashboard/admin/operations" className="mx-4 flex items-center gap-3 rounded-full px-4 py-3 text-[#191C18] dark:text-[#EFF2EB]/70">
            <CircleAlert className="h-4 w-4" />
            System Health
          </Link>
        </nav>
      </aside>

      <main className="flex min-h-screen flex-col md:ml-72">
        <header className="sticky top-0 z-40 flex items-center justify-between bg-[#F8FAF3] dark:bg-[#050813] dark:bg-[#0B1020]/70 px-8 py-4 backdrop-blur-2xl">
          <div className="flex items-center gap-4">
            <Link href="/dashboard/admin/users" className="text-[#191C18] dark:text-[#EFF2EB]/70 hover:text-[#191C18] dark:text-[#EFF2EB]">
              <ArrowLeft className="h-5 w-5" />
            </Link>
            <div className="hidden items-center gap-6 lg:flex">
              <Link href="/dashboard/admin/users" className="text-[#191C18] dark:text-[#EFF2EB]/60">
                Directory
              </Link>
              <span className="border-b-2 border-[#C8F542] pb-1 font-semibold">Roles</span>
              <span className="text-[#191C18] dark:text-[#EFF2EB]/60">Policies</span>
              <Link href="/dashboard/admin/audit" className="text-[#191C18] dark:text-[#EFF2EB]/60">
                Audit Logs
              </Link>
            </div>
          </div>
          <div className="flex items-center gap-4">
            <Bell className="h-5 w-5 text-[#191C18] dark:text-[#EFF2EB]/70" />
            <Settings className="h-5 w-5 text-[#191C18] dark:text-[#EFF2EB]/70" />
            <span className="rounded-full bg-[#73FCCF] px-2 py-1 text-[10px] font-bold uppercase tracking-[0.12em] text-[#00513D]">
              Live_Env
            </span>
          </div>
        </header>

        <div className="mx-auto w-full max-w-7xl p-8">
          <section className="mb-8 flex flex-col justify-between gap-6 md:flex-row md:items-end">
            <div>
              <div className="mb-2 flex items-center gap-3">
                <span
                  className={[
                    "rounded-full px-3 py-1 text-[10px] font-bold uppercase tracking-[0.16em]",
                    user.accountState === AccountState.ACTIVE
                      ? "bg-[#85FB9A] text-[#007431]"
                      : "bg-[#FFDAD6] text-[#93000A]",
                  ].join(" ")}
                >
                  {user.accountState === AccountState.ACTIVE ? "Account Active" : user.accountState}
                </span>
                <span className="font-ledger text-xs text-[#444935] dark:text-[#9EA8CC] dark:text-[#AAB3C8]">Last updated: {formatDate(user.updatedAt)}</span>
              </div>
              <h2 className="font-headline text-6xl font-extrabold tracking-tight">{user.name || "Unnamed User"}</h2>
              <p className="max-w-md text-[#444935] dark:text-[#9EA8CC] dark:text-[#AAB3C8]">Comprehensive security audit and access management for this profile.</p>
            </div>
            <div className="flex gap-3">
              <a
                href="#access-control"
                className="rounded-full bg-[#E7E9E2] dark:bg-[#171F3D] px-6 py-3 font-bold text-[#444935] dark:text-[#9EA8CC] dark:text-[#AAB3C8]"
              >
                Manage Account State
              </a>
              <a
                href="#access-control"
                className="rounded-full bg-[#C8F542] px-6 py-3 font-extrabold text-[#566E00] shadow-[0_20px_40px_rgba(200,245,66,0.15)]"
              >
                Apply Role Change
              </a>
            </div>
          </section>

          <div className="grid grid-cols-1 gap-6 md:grid-cols-12">
            <div className="space-y-6 md:col-span-4">
              <div className="rounded-3xl bg-[#F2F4ED] dark:bg-[#0B1227] dark:bg-[#11192B] p-8">
                <div className="mb-6 flex flex-col items-center text-center">
                  <div className="mb-4 h-24 w-24 overflow-hidden rounded-full border-2 border-[#C8F542] bg-white dark:bg-[#111A42] dark:bg-[#121a2f]">
                    {user.image ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={user.image} alt={user.name || user.email} className="h-full w-full object-cover" />
                    ) : (
                      <div className="flex h-full w-full items-center justify-center font-headline text-3xl font-bold text-[#4F6600]">
                        {(user.name || user.email).slice(0, 2).toUpperCase()}
                      </div>
                    )}
                  </div>
                  <h3 className="font-headline text-3xl font-bold">Identity Profile</h3>
                  <p className="font-ledger text-sm text-[#444935] dark:text-[#9EA8CC] dark:text-[#AAB3C8]">{user.id}</p>
                </div>
                <div className="space-y-4">
                  <div className="border-b border-[#C4C9AF] dark:border-[#2A3550]/20 dark:border-[#2A3550] pb-3">
                    <p className="text-[10px] font-bold uppercase tracking-[0.16em] text-[#747963] dark:text-[#8B97B5]">Email Address</p>
                    <p className="font-medium text-[#191C18] dark:text-[#EFF2EB]">{user.email}</p>
                  </div>
                  <div className="border-b border-[#C4C9AF] dark:border-[#2A3550]/20 dark:border-[#2A3550] pb-3">
                    <p className="text-[10px] font-bold uppercase tracking-[0.16em] text-[#747963] dark:text-[#8B97B5]">Join Date</p>
                    <p className="font-ledger text-sm text-[#191C18] dark:text-[#EFF2EB]">{formatDate(user.createdAt)}</p>
                  </div>
                  <div>
                    <p className="text-[10px] font-bold uppercase tracking-[0.16em] text-[#747963] dark:text-[#8B97B5]">Verification Status</p>
                    <div className="mt-2 flex items-center gap-2 text-[#006E2D]">
                      <ShieldCheck className="h-4 w-4" />
                      <MailCheck className={user.emailVerified ? "h-4 w-4" : "h-4 w-4 opacity-30"} />
                      <Smartphone className={user.phone ? "h-4 w-4" : "h-4 w-4 opacity-30"} />
                    </div>
                  </div>
                </div>
              </div>

              <div className="rounded-3xl bg-white dark:bg-[#111A42] dark:bg-[#121a2f] p-8 shadow-[0_40px_60px_rgba(25,28,24,0.04)]">
                <h3 className="font-headline text-3xl font-bold">Business Intelligence</h3>
                <div className="mt-6 space-y-5">
                  <div className="flex items-center justify-between text-sm">
                    <span className="text-[#444935] dark:text-[#9EA8CC] dark:text-[#AAB3C8]">Active Escrows</span>
                    <span className="font-ledger text-xl font-bold">{activeEscrows}</span>
                  </div>
                  <div className="flex items-center justify-between text-sm">
                    <span className="text-[#444935] dark:text-[#9EA8CC] dark:text-[#AAB3C8]">Dispute Rate</span>
                    <span className="font-ledger text-xl font-bold text-[#006E2D]">{disputeRate.toFixed(1)}%</span>
                  </div>
                  <div className="flex items-center justify-between text-sm">
                    <span className="text-[#444935] dark:text-[#9EA8CC] dark:text-[#AAB3C8]">Total Volume</span>
                    <span className="font-ledger text-xl font-bold">{formatCurrency(totalVolume)}</span>
                  </div>
                  <div className="h-px bg-[#C4C9AF]/30" />
                  <div className="rounded-2xl bg-[#F2F4ED] dark:bg-[#0B1227] dark:bg-[#11192B] p-4">
                    <div className="mb-2 flex items-center gap-2">
                      <FileText className="h-4 w-4 text-[#006C52]" />
                      <span className="font-bold text-[#191C18] dark:text-[#EFF2EB]">KYC History</span>
                    </div>
                    <p className="text-xs text-[#444935] dark:text-[#9EA8CC] dark:text-[#AAB3C8]">{kycHistoryText}</p>
                  </div>
                </div>
              </div>
            </div>

            <div className="space-y-6 md:col-span-8">
              <div className="rounded-3xl bg-[#F2F4ED] dark:bg-[#0B1227] dark:bg-[#11192B] p-8">
                <div className="mb-6 flex items-center justify-between">
                  <h3 className="font-headline text-4xl font-bold">Account Pulse</h3>
                  <div className="rounded-full bg-white dark:bg-[#111A42] dark:bg-[#121a2f] px-4 py-2 text-xs font-bold uppercase tracking-[0.12em] text-[#191C18] dark:text-[#EFF2EB]">
                    Active Session(s): {activeSessions}
                  </div>
                </div>

                <div className="mb-6 grid grid-cols-1 gap-4 sm:grid-cols-3">
                  <div className="rounded-2xl bg-white dark:bg-[#111A42] dark:bg-[#121a2f] p-5">
                    <p className="text-[10px] font-bold uppercase tracking-[0.16em] text-[#747963] dark:text-[#8B97B5]">Last Session</p>
                    <p className="font-ledger text-sm text-[#191C18] dark:text-[#EFF2EB]">{latestSessionText}</p>
                    <p className="text-xs text-[#444935] dark:text-[#9EA8CC] dark:text-[#AAB3C8]">Derived from current auth sessions.</p>
                  </div>
                  <div className="rounded-2xl bg-white dark:bg-[#111A42] dark:bg-[#121a2f] p-5">
                    <p className="text-[10px] font-bold uppercase tracking-[0.16em] text-[#747963] dark:text-[#8B97B5]">Device Trust</p>
                    <p className="font-headline text-2xl font-bold text-[#191C18] dark:text-[#EFF2EB]">
                      {user.emailVerified ? "High Confidence" : "Limited Confidence"}
                    </p>
                    <p className="text-xs text-[#444935] dark:text-[#9EA8CC] dark:text-[#AAB3C8]">Email verification + active session posture.</p>
                  </div>
                  <div className="rounded-2xl bg-white dark:bg-[#111A42] dark:bg-[#121a2f] p-5">
                    <p className="text-[10px] font-bold uppercase tracking-[0.16em] text-[#747963] dark:text-[#8B97B5]">Risk Signal</p>
                    <p className={["font-headline text-2xl font-bold", risk.className].join(" ")}>{risk.label}</p>
                    <p className="text-xs text-[#444935] dark:text-[#9EA8CC] dark:text-[#AAB3C8]">KYC status: {user.kycStatus}</p>
                  </div>
                </div>

                <div className="rounded-2xl bg-gradient-to-br from-[#73FCCF]/35 to-[#85FB9A]/15 p-6">
                  <p className="font-headline text-5xl font-bold text-[#006C52]">{confidence.toFixed(1)}% Confidence</p>
                  <p className="text-sm text-[#00513D]/80">Predictive behavioral analysis score</p>
                </div>
              </div>

              <AccessControlClient
                actorUserId={session.user.id}
                userId={user.id}
                currentRole={user.role}
                accountState={user.accountState}
                securityReviewStatus={user.securityReviewStatus}
                canManageRoles={canManageRoles}
                canManageState={canManageState}
              />
            </div>
          </div>
        </div>

        <footer className="sticky bottom-0 mt-auto border-t border-[#C4C9AF] dark:border-[#2A3550]/20 dark:border-[#2A3550] bg-white dark:bg-[#111A42] dark:bg-[#121a2f]/80 px-8 py-4 backdrop-blur-xl">
          <div className="mx-auto flex w-full max-w-7xl items-center justify-between">
            <p className="text-xs text-[#444935] dark:text-[#9EA8CC] dark:text-[#AAB3C8]">
              Role: <span className="font-bold text-[#191C18] dark:text-[#EFF2EB]">{roleLabel(user.role)}</span> | Transactions:{" "}
              <span className="font-ledger">{txAggregate._count.id}</span>
            </p>
            <div className="flex items-center gap-4">
              <Link href="/dashboard/admin/users" className="px-6 py-2 text-sm font-semibold text-[#444935] dark:text-[#9EA8CC] dark:text-[#AAB3C8]">
                Cancel
              </Link>
              <a
                href="#access-control"
                className="rounded-full bg-[#191C18] px-8 py-3 text-sm font-extrabold text-white"
              >
                {user.securityReviewStatus === SecurityReviewStatus.COMPLETED
                  ? "Security Review Completed"
                  : "Finalize Security Review"}
              </a>
            </div>
          </div>
        </footer>
      </main>
    </div>
  );
}


