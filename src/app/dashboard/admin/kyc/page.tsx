import Link from "next/link";
import { redirect } from "next/navigation";
import { KycStatus, Prisma } from "@prisma/client";
import {
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ClipboardList,
  Filter,
  Gavel,
  HelpCircle,
  LayoutDashboard,
  LogOut,
  ReceiptText,
  Settings2,
  ShieldCheck,
  Wallet,
} from "lucide-react";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { ADMIN_ROLES, hasAdminPermission } from "@/lib/rbac";
import { EmptyStateCard } from "@/app/_components/empty-states";
import { AdminKycActions } from "./actions-client";

const PAGE_SIZE = 12;

type StatusFilter = "ALL" | KycStatus;
type RiskFilter = "ALL" | "LOW" | "MED" | "HIGH";

const STATUS_FILTERS: Array<{ label: string; value: StatusFilter }> = [
  { label: "All Status", value: "ALL" },
  { label: "Pending", value: "PENDING" },
  { label: "Under Review", value: "NONE" },
  { label: "Approved", value: "VERIFIED" },
  { label: "Rejected", value: "REJECTED" },
];

const RISK_FILTERS: Array<{ label: string; value: RiskFilter }> = [
  { label: "All Risk Levels", value: "ALL" },
  { label: "Low Risk", value: "LOW" },
  { label: "Medium Risk", value: "MED" },
  { label: "High Risk", value: "HIGH" },
];

const RISK_STATUS_MAP: Record<Exclude<RiskFilter, "ALL">, KycStatus[]> = {
  LOW: ["NONE", "VERIFIED"],
  MED: ["PENDING"],
  HIGH: ["REJECTED"],
};

const RISK_META_BY_STATUS: Record<
  KycStatus,
  {
    tier: "LOW" | "MED" | "HIGH";
    score: string;
    classes: string;
    dotClass: string;
  }
> = {
  NONE: {
    tier: "LOW",
    score: "0.02",
    classes: "bg-[#3ECFA5]/10 text-[#006C52]",
    dotClass: "bg-[#3ECFA5]",
  },
  PENDING: {
    tier: "MED",
    score: "0.45",
    classes: "bg-[#E1E3DD] dark:bg-[#1B2540] text-[#444935] dark:text-[#9EA8CC]",
    dotClass: "bg-[#747963]",
  },
  VERIFIED: {
    tier: "LOW",
    score: "0.01",
    classes: "bg-[#3ECFA5]/10 text-[#006C52]",
    dotClass: "bg-[#3ECFA5]",
  },
  REJECTED: {
    tier: "HIGH",
    score: "0.89",
    classes: "bg-[#FFDAD6] text-[#93000A]",
    dotClass: "bg-[#BA1A1A]",
  },
};

function userInitials(value: string) {
  const parts = value.trim().split(/\s+/).filter(Boolean);
  if (parts.length >= 2) return `${parts[0][0] || ""}${parts[1][0] || ""}`.toUpperCase();
  return value.slice(0, 2).toUpperCase();
}

function buildKycHref(params: {
  page?: number;
  q?: string;
  status?: StatusFilter;
  risk?: RiskFilter;
}) {
  const query = new URLSearchParams();
  if (params.page && params.page > 1) query.set("page", params.page.toString());
  if (params.q?.trim()) query.set("q", params.q.trim());
  if (params.status && params.status !== "ALL") query.set("status", params.status);
  if (params.risk && params.risk !== "ALL") query.set("risk", params.risk);
  const queryString = query.toString();
  return queryString ? `/dashboard/admin/kyc?${queryString}` : "/dashboard/admin/kyc";
}

function formatSubmittedDate(value: Date) {
  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "2-digit",
    year: "numeric",
  }).format(value);
}

function getIdentityPreviewClass(status: KycStatus) {
  if (status === "REJECTED") return "from-[#8BC8D7] to-[#E1E3DD]";
  if (status === "PENDING") return "from-[#1f2f40] to-[#4A90A4]";
  return "from-[#7c4a24] to-[#d0b48a]";
}

export default async function AdminKycQueuePage({
  searchParams,
}: {
  searchParams: Promise<{
    q?: string;
    status?: string;
    risk?: string;
    page?: string;
  }>;
}) {
  const session = await auth();
  if (!session?.user?.id) redirect("/session-expired");
  if (!hasAdminPermission(session.user.role, "KYC_MANAGE")) redirect("/unauthorized");

  const params = await searchParams;
  const q = (params.q || "").trim().slice(0, 80);
  const pageValue = Number.parseInt(params.page || "1", 10);
  const page = Number.isFinite(pageValue) && pageValue > 0 ? pageValue : 1;

  const statusParam = (params.status || "ALL").toUpperCase();
  const statusFilter: StatusFilter =
    statusParam === "NONE" ||
    statusParam === "PENDING" ||
    statusParam === "VERIFIED" ||
    statusParam === "REJECTED"
      ? (statusParam as KycStatus)
      : "ALL";

  const riskParam = (params.risk || "ALL").toUpperCase();
  const riskFilter: RiskFilter =
    riskParam === "LOW" || riskParam === "MED" || riskParam === "HIGH"
      ? (riskParam as Exclude<RiskFilter, "ALL">)
      : "ALL";

  const baseStatuses: KycStatus[] =
    statusFilter === "ALL" ? ["NONE", "PENDING", "REJECTED"] : [statusFilter];
  const statusesToQuery =
    riskFilter === "ALL"
      ? baseStatuses
      : baseStatuses.filter((status) => RISK_STATUS_MAP[riskFilter].includes(status));

  const skip = (page - 1) * PAGE_SIZE;
  const searchableWhere: Prisma.UserWhereInput = q
    ? {
        OR: [
          { id: { contains: q, mode: "insensitive" } },
          { name: { contains: q, mode: "insensitive" } },
          { email: { contains: q, mode: "insensitive" } },
          { phone: { contains: q, mode: "insensitive" } },
        ],
      }
    : {};

  const [pendingCount, totalUsersCount, verifiedUsersCount] = await Promise.all([
    db.user.count({
      where: {
        role: { notIn: [...ADMIN_ROLES] },
        kycStatus: { in: ["NONE", "PENDING"] },
      },
    }),
    db.user.count({
      where: { role: { notIn: [...ADMIN_ROLES] } },
    }),
    db.user.count({
      where: { role: { notIn: [...ADMIN_ROLES] }, kycStatus: "VERIFIED" },
    }),
  ]);

  const [users, total] =
    statusesToQuery.length === 0
      ? [[], 0]
      : await Promise.all([
          db.user.findMany({
            where: {
              role: { notIn: [...ADMIN_ROLES] },
              kycStatus: { in: statusesToQuery },
              ...searchableWhere,
            },
            select: {
              id: true,
              name: true,
              email: true,
              kycStatus: true,
              createdAt: true,
            },
            orderBy: [{ createdAt: "asc" }],
            skip,
            take: PAGE_SIZE,
          }),
          db.user.count({
            where: {
              role: { notIn: [...ADMIN_ROLES] },
              kycStatus: { in: statusesToQuery },
              ...searchableWhere,
            },
          }),
        ]);

  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const start = total === 0 ? 0 : (page - 1) * PAGE_SIZE + 1;
  const end = total === 0 ? 0 : Math.min(page * PAGE_SIZE, total);

  const pageNumbers = Array.from({ length: Math.min(totalPages, 3) }, (_, idx) => {
    const startPage = Math.max(1, Math.min(totalPages - 2, page - 1));
    return startPage + idx;
  }).filter((value, idx, arr) => value >= 1 && value <= totalPages && arr.indexOf(value) === idx);

  const successRate = totalUsersCount > 0 ? (verifiedUsersCount / totalUsersCount) * 100 : 0;

  return (
    <div className="min-h-screen bg-[#F8FAF3] dark:bg-[#050813] text-[#191C18] dark:text-[#EFF2EB]">
      <aside className="fixed left-0 top-0 z-40 hidden h-screen w-64 flex-col bg-[#F2F4ED] dark:bg-[#0B1227] py-6 md:flex">
        <div className="px-6 py-8 text-4xl font-bold tracking-tighter">SureDeal Admin</div>

        <nav className="flex flex-1 flex-col gap-1">
          <Link href="/dashboard/admin/operations" className="admin-nav-link">
            <LayoutDashboard className="h-5 w-5" />
            <span>Overview</span>
          </Link>
          <Link href="/dashboard/escrows" className="admin-nav-link">
            <Wallet className="h-5 w-5" />
            <span>Escrows</span>
          </Link>
          <Link href="/dashboard/transactions" className="admin-nav-link">
            <ReceiptText className="h-5 w-5" />
            <span>Transactions</span>
          </Link>
          <Link
            href="/dashboard/admin/kyc"
            className="mr-4 flex items-center gap-3 rounded-r-full bg-[#C8F542] px-6 py-3 text-sm font-bold text-[#191C18] dark:text-[#EFF2EB]"
          >
            <ShieldCheck className="h-5 w-5" />
            <span>KYC Queue</span>
          </Link>
          <Link href="/dashboard/admin/disputes" className="admin-nav-link">
            <Gavel className="h-5 w-5" />
            <span>Disputes</span>
          </Link>
          <Link href="/dashboard/admin/audit" className="admin-nav-link">
            <Settings2 className="h-5 w-5" />
            <span>Operations</span>
          </Link>
        </nav>

        <div className="mb-8 px-6">
          <Link
            href="/dashboard/admin/audit"
            className="flex w-full items-center justify-center gap-2 rounded-full bg-[#C8F542] py-3 font-bold text-[#191C18] dark:text-[#EFF2EB] transition-opacity hover:opacity-90"
          >
            <ClipboardList className="h-4 w-4" />
            Generate Report
          </Link>
        </div>

        <div className="border-t border-[#C4C9AF] dark:border-[#2A3550]/20 px-6 pt-6">
          <div className="mb-6 flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-full bg-white dark:bg-[#111A42] text-sm font-bold">
              {session.user.name?.[0]?.toUpperCase() || "A"}
            </div>
            <div>
              <p className="font-bold text-[#191C18] dark:text-[#EFF2EB]">{session.user.name || "System Controller"}</p>
              <p className="text-xs text-[#191C18] dark:text-[#EFF2EB]/50">SureDeal Admin</p>
            </div>
          </div>
          <Link href="/dashboard/settings" className="admin-nav-link !px-0 !py-2">
            <HelpCircle className="h-5 w-5" />
            <span>Help Center</span>
          </Link>
          <Link href="/auth/login" className="admin-nav-link !px-0 !py-2 text-[#BA1A1A]">
            <LogOut className="h-5 w-5" />
            <span>Logout</span>
          </Link>
        </div>
      </aside>

      <main className="p-6 md:ml-64 md:p-10">
        <header className="mb-12 flex flex-col justify-between gap-6 md:flex-row md:items-end">
          <div>
            <h1 className="font-headline text-6xl font-extrabold tracking-tighter md:text-7xl">
              KYC Review Queue
            </h1>
            <p className="mt-4 max-w-4xl text-lg leading-relaxed text-[#444935] dark:text-[#9EA8CC] md:text-2xl">
              Review and verify high-priority identity documentation. Ensure all risk flags are
              cleared before approving user access to escrow services.
            </p>
          </div>

          <div className="inline-flex items-center gap-3 rounded-full bg-[#EDEFE8] dark:bg-[#111A42] px-6 py-3">
            <ShieldCheck className="h-5 w-5 text-[#006C52]" />
            <span className="font-ledger text-4xl font-bold">{pendingCount}</span>
            <span className="text-xs font-bold uppercase tracking-[0.2em] text-[#747963] dark:text-[#8B97B5]">Pending</span>
          </div>
        </header>

        <section className="mb-8 rounded-3xl bg-[#EDEFE8] dark:bg-[#111A42]/80 p-4">
          <form method="GET" className="flex flex-wrap items-center gap-3">
            <div className="relative min-w-[300px] flex-1">
              <Filter className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-[#747963] dark:text-[#8B97B5]" />
              <input
                type="search"
                name="q"
                defaultValue={q}
                placeholder="Search by name, email or document ID..."
                className="w-full rounded-2xl border-none bg-white dark:bg-[#111A42] py-3 pl-11 pr-4 text-sm text-[#191C18] dark:text-[#EFF2EB] shadow-sm focus:ring-2 focus:ring-[#C8F542]"
              />
            </div>

            <div className="relative">
              <select
                name="status"
                defaultValue={statusFilter}
                className="appearance-none rounded-2xl border-none bg-white dark:bg-[#111A42] py-3 pl-5 pr-10 text-sm font-bold text-[#191C18] dark:text-[#EFF2EB] shadow-sm focus:ring-2 focus:ring-[#C8F542]"
              >
                {STATUS_FILTERS.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
              <ChevronDown className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#747963] dark:text-[#8B97B5]" />
            </div>

            <div className="relative">
              <select
                name="risk"
                defaultValue={riskFilter}
                className="appearance-none rounded-2xl border-none bg-white dark:bg-[#111A42] py-3 pl-5 pr-10 text-sm font-bold text-[#191C18] dark:text-[#EFF2EB] shadow-sm focus:ring-2 focus:ring-[#C8F542]"
              >
                {RISK_FILTERS.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
              <ChevronDown className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#747963] dark:text-[#8B97B5]" />
            </div>

            <button
              type="submit"
              className="rounded-2xl bg-white dark:bg-[#111A42] p-3 text-[#444935] dark:text-[#9EA8CC] shadow-sm transition-colors hover:bg-[#C8F542] hover:text-[#566E00]"
            >
              <Filter className="h-5 w-5" />
            </button>
          </form>
        </section>

        <section className="overflow-hidden rounded-3xl bg-white dark:bg-[#111A42]">
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left">
              <thead>
                <tr className="border-b border-[#C4C9AF] dark:border-[#2A3550]/20 bg-[#F2F4ED] dark:bg-[#0B1227]/70">
                  <th className="px-8 py-5 text-xs font-bold uppercase tracking-widest text-[#747963] dark:text-[#8B97B5]">User</th>
                  <th className="px-6 py-5 text-xs font-bold uppercase tracking-widest text-[#747963] dark:text-[#8B97B5]">Submitted Date</th>
                  <th className="px-6 py-5 text-xs font-bold uppercase tracking-widest text-[#747963] dark:text-[#8B97B5]">Identity Docs</th>
                  <th className="px-6 py-5 text-xs font-bold uppercase tracking-widest text-[#747963] dark:text-[#8B97B5]">Risk Score</th>
                  <th className="px-8 py-5 text-right text-xs font-bold uppercase tracking-widest text-[#747963] dark:text-[#8B97B5]">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#C4C9AF]/20">
                {users.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="px-8 py-8">
                      <EmptyStateCard
                        variant="no-results"
                        title="No KYC requests found"
                        description="No KYC requests matched the current filters. Reset filters or try a broader search."
                        primaryAction={{ label: "Clear Filters", href: "/dashboard/admin/kyc" }}
                        secondaryAction={{ label: "Open User Queue", href: "/dashboard/admin/kyc" }}
                      />
                    </td>
                  </tr>
                ) : (
                  users.map((user) => {
                    const riskMeta = RISK_META_BY_STATUS[user.kycStatus];
                    const displayName = user.name || user.email;

                    return (
                      <tr key={user.id} className="transition-colors hover:bg-[#F8FAF3] dark:bg-[#050813]/80">
                        <td className="px-8 py-6">
                          <div className="flex items-center gap-4">
                            <div className="flex h-10 w-10 items-center justify-center rounded-full bg-[#73FCCF] font-bold text-[#007459]">
                              {userInitials(displayName)}
                            </div>
                            <div>
                              <Link
                                href={`/dashboard/admin/kyc/${user.id}`}
                                className="text-3xl font-bold tracking-tight transition-colors hover:text-[#006C52]"
                              >
                                {displayName}
                              </Link>
                              <p className="text-sm text-[#444935] dark:text-[#9EA8CC]">{user.email}</p>
                            </div>
                          </div>
                        </td>
                        <td className="px-6 py-6 font-ledger text-sm">{formatSubmittedDate(user.createdAt)}</td>
                        <td className="px-6 py-6">
                          <div className="flex gap-2">
                            <div
                              className={`relative h-8 w-12 overflow-hidden rounded-md bg-gradient-to-br ${getIdentityPreviewClass(
                                user.kycStatus
                              )}`}
                            />
                            {user.kycStatus === "NONE" ? (
                              <div className="flex h-8 w-12 items-center justify-center rounded-md border-2 border-dashed border-[#C4C9AF] dark:border-[#2A3550]/40 bg-[#E7E9E2] dark:bg-[#171F3D] text-[#747963] dark:text-[#8B97B5]">
                                +
                              </div>
                            ) : null}
                          </div>
                        </td>
                        <td className="px-6 py-6">
                          <div
                            className={`inline-flex items-center gap-2 rounded-full px-3 py-1 font-ledger text-xs font-bold ${riskMeta.classes}`}
                          >
                            <div className={`h-2 w-2 rounded-full ${riskMeta.dotClass}`} />
                            {`${riskMeta.score} ${riskMeta.tier}`}
                          </div>
                        </td>
                        <td className="px-8 py-6 text-right">
                          <AdminKycActions userId={user.id} riskTier={riskMeta.tier} />
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </section>

        <footer className="mt-8 flex flex-wrap items-center justify-between gap-4">
          <p className="text-sm text-[#444935] dark:text-[#9EA8CC]">
            Showing <span className="font-bold">{start === 0 ? "0" : `${start}-${end}`}</span> of{" "}
            <span className="font-bold">{total}</span> verification requests
          </p>
          <div className="flex items-center gap-2">
            {page > 1 ? (
              <Link
                href={buildKycHref({
                  page: page - 1,
                  q,
                  status: statusFilter,
                  risk: riskFilter,
                })}
                className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#EDEFE8] dark:bg-[#111A42] text-[#444935] dark:text-[#9EA8CC] transition-colors hover:bg-[#C8F542]"
              >
                <ChevronLeft className="h-4 w-4" />
              </Link>
            ) : (
              <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#EDEFE8] dark:bg-[#111A42] text-[#A0A49A]">
                <ChevronLeft className="h-4 w-4" />
              </span>
            )}

            {pageNumbers.map((pageNumber) => (
              <Link
                key={pageNumber}
                href={buildKycHref({
                  page: pageNumber,
                  q,
                  status: statusFilter,
                  risk: riskFilter,
                })}
                className={`flex h-10 w-10 items-center justify-center rounded-xl text-sm font-bold ${
                  pageNumber === page
                    ? "bg-[#C8F542] text-[#566E00]"
                    : "bg-[#EDEFE8] dark:bg-[#111A42] text-[#444935] dark:text-[#9EA8CC] transition-colors hover:bg-[#C8F542]"
                }`}
              >
                {pageNumber}
              </Link>
            ))}

            {page < totalPages ? (
              <Link
                href={buildKycHref({
                  page: page + 1,
                  q,
                  status: statusFilter,
                  risk: riskFilter,
                })}
                className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#EDEFE8] dark:bg-[#111A42] text-[#444935] dark:text-[#9EA8CC] transition-colors hover:bg-[#C8F542]"
              >
                <ChevronRight className="h-4 w-4" />
              </Link>
            ) : (
              <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#EDEFE8] dark:bg-[#111A42] text-[#A0A49A]">
                <ChevronRight className="h-4 w-4" />
              </span>
            )}
          </div>
        </footer>

        <section className="mt-16 grid grid-cols-1 gap-8 xl:grid-cols-12">
          <div className="rounded-[2rem] bg-[#73FCCF]/20 p-8 xl:col-span-8">
            <h3 className="font-headline text-4xl font-bold tracking-tight">Risk Intelligence Insights</h3>
            <p className="mt-4 max-w-4xl text-lg leading-relaxed text-[#444935] dark:text-[#9EA8CC]">
              System automated flags have detected a 14% increase in synthetic identity attempts
              this week. Cross-reference all &quot;Medium Risk&quot; scores with recent transaction locations.
            </p>
            <div className="mt-8 grid gap-4 sm:grid-cols-2">
              <div className="rounded-3xl bg-white dark:bg-[#111A42] p-5">
                <p className="text-xs font-bold uppercase tracking-widest text-[#747963] dark:text-[#8B97B5]">Success Rate</p>
                <p className="mt-2 font-ledger text-5xl font-bold text-[#007459]">
                  {`${successRate.toFixed(1)}%`}
                </p>
              </div>
              <div className="rounded-3xl bg-white dark:bg-[#111A42] p-5">
                <p className="text-xs font-bold uppercase tracking-widest text-[#747963] dark:text-[#8B97B5]">Avg. Review</p>
                <p className="mt-2 font-ledger text-5xl font-bold text-[#007459]">4.2m</p>
              </div>
            </div>
          </div>

          <div className="flex flex-col justify-between rounded-[2rem] bg-[#C8F542] p-8 xl:col-span-4">
            <div>
              <ShieldCheck className="h-8 w-8 text-[#566E00]" />
              <h4 className="mt-5 font-headline text-4xl font-bold tracking-tight text-[#566E00]">
                Review Guidelines
              </h4>
              <p className="mt-4 text-lg leading-relaxed text-[#566E00]/85">
                Verify document expiration, photo clarity, and MRZ consistency. Any discrepancy in
                address should trigger a &quot;Request More Info&quot; action.
              </p>
            </div>
            <button className="mt-6 text-left text-lg font-bold text-[#566E00] underline underline-offset-4">
              View Internal Policy
            </button>
          </div>
        </section>
      </main>

      <style>{`
        .admin-nav-link {
          display: flex;
          align-items: center;
          gap: 0.75rem;
          padding: 0.75rem 1.5rem;
          color: rgb(25 28 24 / 0.7);
          font-weight: 500;
          font-size: 0.875rem;
          transition: transform 200ms, background-color 200ms;
        }
        .admin-nav-link:hover {
          transform: translateX(0.25rem);
          background: rgb(248 250 243 / 0.5);
        }
      `}</style>
    </div>
  );
}


