import Link from "next/link";
import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { hasAdminPermission } from "@/lib/rbac";
import { formatCurrency } from "@/lib/utils";
import { DisputeStatus, Prisma } from "@prisma/client";
import {
  Bell,
  ChevronRight,
  Gavel,
  Home,
  LockKeyhole,
  Menu,
  Search,
  Settings,
  ShieldCheck,
  ShieldPlus,
} from "lucide-react";

type DisputeTab = "open" | "under_review" | "resolved";

const TAB_STATUS_MAP: Record<DisputeTab, DisputeStatus[]> = {
  open: [DisputeStatus.OPEN],
  under_review: [DisputeStatus.UNDER_REVIEW, DisputeStatus.EVIDENCE_REQUESTED, DisputeStatus.ESCALATED],
  resolved: [DisputeStatus.RESOLVED_BUYER, DisputeStatus.RESOLVED_SELLER, DisputeStatus.CLOSED],
};

function getCurrentTab(tab?: string): DisputeTab {
  if (tab === "under_review" || tab === "resolved") return tab;
  return "open";
}

function buildTabHref(tab: DisputeTab) {
  return tab === "open" ? "/dashboard/disputes" : `/dashboard/disputes?tab=${tab}`;
}

function disputeStatusPill(status: DisputeStatus) {
  if (status === DisputeStatus.OPEN) return "bg-[#85FB9A] text-[#007431]";
  if (status === DisputeStatus.UNDER_REVIEW || status === DisputeStatus.EVIDENCE_REQUESTED)
    return "bg-[#73FCCF] text-[#007459]";
  if (status === DisputeStatus.ESCALATED) return "bg-[#FFE0B2] text-[#9A4D00]";
  return "bg-[#E7E9E2] dark:bg-[#171F3D] text-[#444935] dark:text-[#9EA8CC]";
}

function prettyDisputeStatus(status: string) {
  return status.replaceAll("_", " ");
}

function canViewResolutionReport(status: DisputeStatus) {
  return (
    status === DisputeStatus.RESOLVED_BUYER ||
    status === DisputeStatus.RESOLVED_SELLER ||
    status === DisputeStatus.CLOSED
  );
}

export default async function DisputesPage({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string }>;
}) {
  const session = await auth();
  if (!session?.user?.id) redirect("/session-expired");
  const isAdmin = hasAdminPermission(session.user.role, "DISPUTE_MANAGE");

  const params = await searchParams;
  const currentTab = getCurrentTab(params.tab);
  const statusFilter = TAB_STATUS_MAP[currentTab];

  const baseWhere: Prisma.DisputeWhereInput = isAdmin
    ? {}
    : {
        OR: [
          { openedById: session.user.id },
          { escrow: { buyerId: session.user.id } },
          { escrow: { sellerId: session.user.id } },
        ],
      };

  const where: Prisma.DisputeWhereInput = {
    AND: [baseWhere, { status: { in: statusFilter } }],
  };

  const [disputes, allVisibleDisputes] = await Promise.all([
    db.dispute.findMany({
      where,
      include: {
        escrow: {
          select: {
            id: true,
            title: true,
            amount: true,
            buyerId: true,
            sellerId: true,
            buyer: { select: { name: true, email: true } },
            seller: { select: { name: true, email: true } },
          },
        },
      },
      orderBy: { updatedAt: "desc" },
    }),
    db.dispute.findMany({
      where: baseWhere,
      select: {
        id: true,
        status: true,
        createdAt: true,
        resolvedAt: true,
        escrow: { select: { amount: true } },
      },
    }),
  ]);

  const activeStatuses: DisputeStatus[] = [
    DisputeStatus.OPEN,
    DisputeStatus.UNDER_REVIEW,
    DisputeStatus.EVIDENCE_REQUESTED,
    DisputeStatus.ESCALATED,
  ];
  const resolvedStatuses: DisputeStatus[] = [
    DisputeStatus.RESOLVED_BUYER,
    DisputeStatus.RESOLVED_SELLER,
    DisputeStatus.CLOSED,
  ];

  const totalInDispute = allVisibleDisputes
    .filter((d) => activeStatuses.includes(d.status))
    .reduce((sum, d) => sum + d.escrow.amount, BigInt(0));

  const resolvedDisputes = allVisibleDisputes.filter((d) => resolvedStatuses.includes(d.status));
  const successRate = allVisibleDisputes.length
    ? (resolvedDisputes.length / allVisibleDisputes.length) * 100
    : 100;

  const resolvedWithTime = resolvedDisputes.filter((d) => d.resolvedAt);
  const avgResolutionHours = resolvedWithTime.length
    ? Math.max(
        1,
        Math.round(
          resolvedWithTime.reduce((sum, d) => {
            const start = d.createdAt.getTime();
            const end = (d.resolvedAt || d.createdAt).getTime();
            return sum + Math.max(0, end - start);
          }, 0) /
            resolvedWithTime.length /
            (1000 * 60 * 60)
        )
      )
    : 14;

  return (
    <div className="min-h-screen bg-[#F8FAF3] dark:bg-[#050813] pb-28 text-[#191C18] dark:text-[#EFF2EB] md:pb-0">
      <nav className="sticky top-0 z-50 border-b border-[#C4C9AF] dark:border-[#2A3550]/20 bg-[#F8FAF3] dark:bg-[#050813]/70 backdrop-blur-xl">
        <div className="mx-auto flex w-full max-w-screen-2xl items-center justify-between px-4 py-4 sm:px-6 md:px-8">
          <span className="font-headline text-2xl font-black tracking-tighter sm:text-3xl">SureDeal</span>

          <div className="hidden items-center gap-8 md:flex">
            <Link
              href="/dashboard"
              className="font-headline text-sm font-semibold tracking-tight text-[#191C18] dark:text-[#EFF2EB]/60 transition-colors hover:text-[#006C52]"
            >
              Dashboard
            </Link>
            <Link
              href="/dashboard/escrows"
              className="font-headline text-sm font-semibold tracking-tight text-[#191C18] dark:text-[#EFF2EB]/60 transition-colors hover:text-[#006C52]"
            >
              Escrows
            </Link>
            <Link
              href="/dashboard/disputes"
              className="border-b-2 border-[#C8F542] font-headline text-sm font-semibold tracking-tight text-[#006C52]"
            >
              Disputes
            </Link>
          </div>

          <div className="flex items-center gap-3 sm:gap-6">
            <div className="hidden items-center gap-4 lg:flex">
              <Link href="/dashboard/notifications">
                <Bell className="h-5 w-5 text-[#444935] dark:text-[#9EA8CC]" />
              </Link>
              <Link href="/dashboard/settings">
                <Settings className="h-5 w-5 text-[#444935] dark:text-[#9EA8CC]" />
              </Link>
            </div>
            {!isAdmin ? (
              <Link
                href="/dashboard/escrows/new"
                className="hidden rounded-full bg-[#C8F542] px-6 py-2.5 text-sm font-bold text-[#566E00] transition-transform active:scale-95 sm:inline-flex"
              >
                Create Deal
              </Link>
            ) : null}
          </div>
        </div>
      </nav>

      <main className="mx-auto max-w-screen-2xl px-4 pb-24 pt-8 sm:px-6 md:px-8 md:pt-12">
        <header className="mb-12 flex flex-col gap-6 md:flex-row md:items-end md:justify-between">
          <div>
            <h1 className="font-headline text-4xl font-extrabold tracking-tight sm:text-5xl md:text-6xl">Disputes</h1>
            <p className="mt-2 max-w-lg leading-relaxed text-[#444935] dark:text-[#9EA8CC]">
              Track and manage active resolutions. Our ethereal vault ensures every transaction is
              protected by neutral mediation.
            </p>
          </div>

          <div className="flex w-full flex-wrap gap-1 rounded-2xl bg-[#F2F4ED] p-1.5 dark:bg-[#0B1227] md:w-auto md:flex-nowrap">
            {(
              [
                { tab: "open", label: "Open" },
                { tab: "under_review", label: "Under Review" },
                { tab: "resolved", label: "Resolved" },
              ] as const
            ).map((item) => (
              <Link
                key={item.tab}
                href={buildTabHref(item.tab)}
                className={`rounded-xl px-4 py-2.5 text-sm font-semibold transition-colors sm:px-6 ${
                  currentTab === item.tab
                    ? "bg-white dark:bg-[#111A42] text-[#006C52] shadow-sm"
                    : "text-[#444935] dark:text-[#9EA8CC] hover:text-[#191C18] dark:text-[#EFF2EB]"
                }`}
              >
                {item.label}
              </Link>
            ))}
          </div>
        </header>

        <section className="mb-12 grid grid-cols-1 gap-6 md:grid-cols-3">
          <div className="relative overflow-hidden rounded-[32px] bg-white dark:bg-[#111A42] p-5 sm:p-8 md:col-span-2">
            <div className="relative z-10">
              <p className="font-label text-xs font-bold uppercase tracking-[0.2em] text-[#007431]">Active Volume</p>
              <h3 className="mt-1 font-headline text-3xl font-bold sm:text-4xl md:text-5xl">Security Mesh Active</h3>
              <div className="mt-6 flex flex-col gap-4 sm:flex-row sm:gap-12">
                <div>
                  <p className="text-sm text-[#444935] dark:text-[#9EA8CC]">Total in Dispute</p>
                  <p className="font-mono text-2xl font-bold text-[#006C52] sm:text-3xl md:text-4xl">
                    {formatCurrency(totalInDispute)}
                  </p>
                </div>
                <div>
                  <p className="text-sm text-[#444935] dark:text-[#9EA8CC]">Success Rate</p>
                  <p className="font-mono text-2xl font-bold text-[#006C52] sm:text-3xl md:text-4xl">
                    {successRate.toFixed(1)}%
                  </p>
                </div>
              </div>
            </div>
            <div className="absolute right-0 top-0 p-8">
              <ShieldCheck className="h-20 w-20 text-[#C8F542]/30" />
            </div>
          </div>

          <div className="flex flex-col justify-between rounded-[32px] bg-[#C8F542] p-5 sm:p-8">
            <Gavel className="h-10 w-10 text-[#566E00]" />
            <div>
              <h4 className="font-headline text-2xl font-bold leading-tight text-[#566E00] sm:text-3xl md:text-4xl">
                Fast Resolution Mediation
              </h4>
              <p className="mt-2 text-sm text-[#566E00]/80">Avg. resolution time: {avgResolutionHours}h</p>
            </div>
          </div>
        </section>

        <section className="overflow-hidden rounded-[32px] bg-white dark:bg-[#111A42]">
          <div className="space-y-3 p-4 md:hidden">
            {disputes.length === 0 ? (
              <div className="rounded-2xl px-4 py-10 text-center">
                <div className="mb-6 flex justify-center">
                  <div className="flex h-16 w-16 items-center justify-center rounded-full bg-[#F2F4ED] dark:bg-[#0B1227]">
                    <Gavel className="h-8 w-8 text-[#C4C9AF]" />
                  </div>
                </div>
                <h4 className="font-headline text-xl font-bold">No disputes yet.</h4>
                <p className="mt-2 text-sm text-[#747963] dark:text-[#8B97B5]">Everything is running smoothly in your vault.</p>
              </div>
            ) : (
              disputes.map((dispute) => (
                <Link
                  key={dispute.id}
                  href={`/dashboard/escrows/${dispute.escrow.id}`}
                  className="block rounded-2xl border border-[#E7E9E2] px-4 py-4 dark:border-[#2A3550]/30"
                >
                  <div className="flex items-center justify-between gap-3">
                    <span
                      className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[10px] font-bold uppercase ${disputeStatusPill(
                        dispute.status
                      )}`}
                    >
                      <span className="h-1.5 w-1.5 rounded-full bg-current" />
                      {prettyDisputeStatus(dispute.status)}
                    </span>
                    <span className="font-mono text-[10px] text-[#747963] dark:text-[#8B97B5]">
                      #{dispute.escrow.id.slice(0, 10).toUpperCase()}
                    </span>
                  </div>
                  <p className="mt-2 text-base font-semibold">{prettyDisputeStatus(dispute.reason)}</p>
                  <p className="mt-1 text-sm text-[#444935] dark:text-[#9EA8CC]">{dispute.description}</p>
                  <p className="mt-3 text-xs text-[#747963] dark:text-[#8B97B5]">
                    Updated{" "}
                    {new Date(dispute.updatedAt).toLocaleString("en-US", {
                      month: "short",
                      day: "numeric",
                      hour: "numeric",
                      minute: "2-digit",
                    })}
                  </p>
                  {canViewResolutionReport(dispute.status) ? (
                    <div className="mt-3">
                      <span className="inline-flex items-center rounded-full bg-[#F2F4ED] px-3 py-1 text-[10px] font-bold uppercase tracking-[0.12em] text-[#006C52] dark:bg-[#0B1227]">
                        Resolution report available
                      </span>
                    </div>
                  ) : null}
                </Link>
              ))
            )}
          </div>

          <div className="hidden overflow-x-auto md:block">
            <table className="w-full border-collapse text-left">
              <thead>
                <tr className="bg-[#F2F4ED] dark:bg-[#0B1227]/50">
                  <th className="px-8 py-5 font-label text-xs font-bold uppercase tracking-[0.2em] text-[#444935] dark:text-[#9EA8CC]">
                    Escrow ID
                  </th>
                  <th className="px-8 py-5 font-label text-xs font-bold uppercase tracking-[0.2em] text-[#444935] dark:text-[#9EA8CC]">
                    Reason
                  </th>
                  <th className="px-8 py-5 font-label text-xs font-bold uppercase tracking-[0.2em] text-[#444935] dark:text-[#9EA8CC]">
                    Status
                  </th>
                  <th className="px-8 py-5 font-label text-xs font-bold uppercase tracking-[0.2em] text-[#444935] dark:text-[#9EA8CC]">
                    Last Update
                  </th>
                  <th className="px-8 py-5 text-right font-label text-xs font-bold uppercase tracking-[0.2em] text-[#444935] dark:text-[#9EA8CC]">
                    Action
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#C4C9AF]/25">
                {disputes.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="px-8 py-28 text-center">
                      <div className="mx-auto flex w-fit flex-col items-center">
                        <div className="mb-6 flex h-24 w-24 items-center justify-center rounded-full bg-[#F2F4ED] dark:bg-[#0B1227]">
                          <Gavel className="h-10 w-10 text-[#C4C9AF]" />
                        </div>
                        <h4 className="font-headline text-3xl font-bold md:text-xl">No disputes yet.</h4>
                        <p className="mt-2 text-sm text-[#747963] dark:text-[#8B97B5]">Everything is running smoothly in your vault.</p>
                      </div>
                    </td>
                  </tr>
                ) : (
                  disputes.map((dispute) => (
                    <tr key={dispute.id} className="group transition-colors hover:bg-[#F2F4ED] dark:bg-[#0B1227]/30">
                      <td className="px-8 py-6 font-mono text-sm font-medium">#{dispute.escrow.id.slice(0, 10).toUpperCase()}</td>
                      <td className="px-8 py-6">
                        <div className="flex flex-col">
                          <span className="text-3xl font-semibold md:text-base">
                            {prettyDisputeStatus(dispute.reason)}
                          </span>
                          <span className="text-xs text-[#747963] dark:text-[#8B97B5]">{dispute.description}</span>
                        </div>
                      </td>
                      <td className="px-8 py-6">
                        <span
                          className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-bold ${disputeStatusPill(
                            dispute.status
                          )}`}
                        >
                          <span className="h-1.5 w-1.5 rounded-full bg-current" />
                          {prettyDisputeStatus(dispute.status)}
                        </span>
                      </td>
                      <td className="px-8 py-6 text-sm text-[#444935] dark:text-[#9EA8CC]">
                        {new Date(dispute.updatedAt).toLocaleString("en-US", {
                          month: "short",
                          day: "numeric",
                          hour: "numeric",
                          minute: "2-digit",
                        })}
                      </td>
                      <td className="px-8 py-6 text-right">
                        <div className="ml-auto flex items-center justify-end gap-4">
                          {canViewResolutionReport(dispute.status) ? (
                            <Link
                              href={`/dashboard/disputes/${dispute.id}/report`}
                              className="inline-flex items-center gap-1 text-sm font-bold text-[#006C52] hover:underline"
                            >
                              Report
                            </Link>
                          ) : null}
                          <Link
                            href={`/dashboard/escrows/${dispute.escrow.id}`}
                            className="inline-flex items-center gap-1 text-sm font-bold text-[#006C52] hover:underline"
                          >
                            View Details
                            <ChevronRight className="h-4 w-4" />
                          </Link>
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </section>

        <section className="mt-24 grid items-center gap-12 md:grid-cols-2">
          <div className="relative aspect-[16/9] overflow-hidden rounded-[32px]">
            <img
              alt="Safe digital transaction"
              className="h-full w-full object-cover"
              src="https://lh3.googleusercontent.com/aida-public/AB6AXuBefeH-N9AyKY5ErE3Zc1B4nSwf9h7Mi88xMpEr_qpMvBZV4SwIwkrEZ1PTqEz4mfYriUNrzosmPqC1_LGEcg-b8y3TRt34LLhDDLFralcX7b9mG07eW8-r8hbwnNN_qY5dCwIPXhFqn5Zex_pOjtfn60V56mMicg7yGGzDG9lvT1cUpi3SlFQWSRGYZ3IGNJUP2RO5anQpIpfhyRyocOiRFxcu_596tsaxE84CElUlM9enOGWIgYyHi2yoNPbtAN4W9e1G_REkyi4"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-[#F8FAF3]/80 to-transparent" />
          </div>
          <div className="md:pl-8">
            <span className="mb-4 block font-label text-xs font-bold uppercase tracking-[0.2em] text-[#007431]">
              Resolution Philosophy
            </span>
            <h2 className="font-headline text-3xl font-bold tracking-tight sm:text-4xl md:text-5xl">
              Trust is built on the strength of the fallback.
            </h2>
            <p className="mt-6 text-base leading-relaxed text-[#444935] dark:text-[#9EA8CC] sm:text-lg">
              Our escrow architecture is not just about moving money; it is about the security of
              knowing that if a deal deviates, our neutral mediation layer activates instantly.
              Precision, speed, and fairness, the three pillars of the SureDeal vault.
            </p>
            <div className="mt-8 flex gap-4 text-[#006C52]">
              <ShieldCheck className="h-5 w-5" />
              <LockKeyhole className="h-5 w-5" />
              <ShieldPlus className="h-5 w-5" />
            </div>
          </div>
        </section>
      </main>

      <nav className="fixed bottom-0 left-0 z-50 flex w-full items-center justify-around rounded-t-[32px] border-t border-[#C4C9AF] dark:border-[#2A3550]/20 bg-white dark:bg-[#111A42]/80 px-4 pb-8 pt-4 shadow-[0_-10px_40px_rgba(25,28,24,0.05)] backdrop-blur-2xl md:hidden">
        <Link
          href="/dashboard"
          className="flex flex-col items-center justify-center text-[#191C18] dark:text-[#EFF2EB]/40 transition-transform active:scale-90"
        >
          <Home className="h-5 w-5" />
          <span className="mt-1 text-[10px] font-bold uppercase tracking-widest">Home</span>
        </Link>
        <Link
          href="/dashboard/escrows"
          className="flex flex-col items-center justify-center text-[#191C18] dark:text-[#EFF2EB]/40 transition-transform active:scale-90"
        >
          <Search className="h-5 w-5" />
          <span className="mt-1 text-[10px] font-bold uppercase tracking-widest">Deals</span>
        </Link>
        <Link
          href="/dashboard/disputes"
          className="-mt-6 flex h-14 w-14 flex-col items-center justify-center rounded-full bg-[#C8F542] text-[#191C18] dark:text-[#EFF2EB] shadow-lg shadow-[#C8F542]/40 transition-transform active:scale-90"
        >
          <Gavel className="h-5 w-5" />
          <span className="mt-1 text-[10px] font-bold uppercase tracking-widest">Disputes</span>
        </Link>
        <Link
          href="/dashboard/notifications"
          className="flex flex-col items-center justify-center text-[#191C18] dark:text-[#EFF2EB]/40 transition-transform active:scale-90"
        >
          <Bell className="h-5 w-5" />
          <span className="mt-1 text-[10px] font-bold uppercase tracking-widest">Alerts</span>
        </Link>
        <Link
          href="/dashboard/settings"
          className="flex flex-col items-center justify-center text-[#191C18] dark:text-[#EFF2EB]/40 transition-transform active:scale-90"
        >
          <Menu className="h-5 w-5" />
          <span className="mt-1 text-[10px] font-bold uppercase tracking-widest">Menu</span>
        </Link>
      </nav>
    </div>
  );
}


