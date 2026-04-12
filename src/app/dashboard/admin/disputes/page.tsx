import Link from "next/link";
import { redirect } from "next/navigation";
import { DisputeReason, DisputeStatus, Prisma } from "@prisma/client";
import {
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Filter,
  Gavel,
  LayoutDashboard,
  LogOut,
  ReceiptText,
  Search,
  Settings2,
  ShieldCheck,
  Wallet,
} from "lucide-react";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { hasAdminPermission } from "@/lib/rbac";
import { formatCurrency } from "@/lib/utils";
import { EmptyStateCard } from "@/app/_components/empty-states";
import { AdminDisputeTriageActions } from "./triage-actions-client";

const OPEN_DISPUTE_STATUSES: DisputeStatus[] = [
  "OPEN",
  "UNDER_REVIEW",
  "EVIDENCE_REQUESTED",
  "ESCALATED",
];

const PAGE_SIZE = 20;
type OwnerFilter = "ALL" | "MINE" | "UNASSIGNED";
type OpenDisputeStatus = "OPEN" | "UNDER_REVIEW" | "EVIDENCE_REQUESTED" | "ESCALATED";

const STATUS_FILTERS: Array<{ label: string; value: "ALL" | OpenDisputeStatus }> = [
  { label: "All Open", value: "ALL" },
  { label: "Investigation", value: "UNDER_REVIEW" },
  { label: "Awaiting Evidence", value: "EVIDENCE_REQUESTED" },
  { label: "Arbitration", value: "ESCALATED" },
  { label: "New", value: "OPEN" },
];

const OWNER_FILTERS: Array<{ label: string; value: OwnerFilter }> = [
  { label: "Assigned To: All", value: "ALL" },
  { label: "Assigned To: Me", value: "MINE" },
  { label: "Assigned To: Unassigned", value: "UNASSIGNED" },
];

const OPEN_DISPUTE_STATUS_SET = new Set<DisputeStatus>(OPEN_DISPUTE_STATUSES);
const DISPUTE_REASON_SEARCH_VALUES: DisputeReason[] = [
  "NON_DELIVERY",
  "NOT_AS_DESCRIBED",
  "DAMAGED",
  "FRAUD",
  "CHARGEBACK",
  "OTHER",
];

function getAgeLabel(createdAt: Date, nowTs: number) {
  const totalHours = Math.max(0, Math.floor((nowTs - createdAt.getTime()) / (60 * 60 * 1000)));
  if (totalHours < 1) return "<1h";
  if (totalHours < 24) return `${totalHours}h`;
  const days = Math.floor(totalHours / 24);
  return `${days}d`;
}

function getDueAtByStatus(params: {
  status: DisputeStatus;
  firstResponseDueAt: Date | null;
  evidenceDueAt: Date | null;
  resolutionDueAt: Date | null;
}) {
  if (params.status === "OPEN") return params.firstResponseDueAt || params.resolutionDueAt;
  if (params.status === "EVIDENCE_REQUESTED") return params.evidenceDueAt || params.resolutionDueAt;
  return params.resolutionDueAt;
}

function getSlaMeta(params: {
  status: DisputeStatus;
  firstResponseDueAt: Date | null;
  evidenceDueAt: Date | null;
  resolutionDueAt: Date | null;
  nowTs: number;
}) {
  const dueAt = getDueAtByStatus(params);
  if (!dueAt) {
    return {
      elapsedPercent: 0,
      toneTextClass: "text-[#BA1A1A]",
      toneBarClass: "bg-[#BA1A1A]",
      toneLabel: "No SLA due date",
      isCritical: true,
    };
  }

  const totalWindowHours = params.status === "OPEN" ? 4 : params.status === "EVIDENCE_REQUESTED" ? 48 : 72;
  const remainingHours = (dueAt.getTime() - params.nowTs) / (60 * 60 * 1000);
  const elapsedPercent = Math.min(
    100,
    Math.max(0, Math.round(((totalWindowHours - remainingHours) / totalWindowHours) * 100))
  );

  if (remainingHours <= 4 || params.status === "ESCALATED") {
    return {
      elapsedPercent,
      toneTextClass: "text-[#BA1A1A]",
      toneBarClass: "bg-[#BA1A1A]",
      toneLabel: remainingHours <= 0 ? "Overdue" : `Risk: ${remainingHours.toFixed(1)}h left`,
      isCritical: true,
    };
  }

  if (elapsedPercent <= 20 || params.status === "OPEN") {
    return {
      elapsedPercent,
      toneTextClass: "text-[#566E00]",
      toneBarClass: "bg-[#ABD61F]",
      toneLabel: `Fresh: ${elapsedPercent}% elapsed`,
      isCritical: false,
    };
  }

  return {
    elapsedPercent,
    toneTextClass: "text-[#006C52]",
    toneBarClass: "bg-[#50DDB2]",
    toneLabel: `On-track: ${elapsedPercent}% elapsed`,
    isCritical: false,
  };
}

function getStatusMeta(status: DisputeStatus) {
  switch (status) {
    case "OPEN":
      return {
        label: "New",
        classes: "bg-[#73FCCF] text-[#007459]",
      };
    case "UNDER_REVIEW":
      return {
        label: "Investigation",
        classes: "bg-[#E7E9E2] dark:bg-[#171F3D] text-[#444935] dark:text-[#9EA8CC]",
      };
    case "EVIDENCE_REQUESTED":
      return {
        label: "Awaiting Evidence",
        classes: "bg-[#E7E9E2] dark:bg-[#171F3D] text-[#444935] dark:text-[#9EA8CC]",
      };
    case "ESCALATED":
      return {
        label: "Arbitration",
        classes: "bg-[#FFDAD6] text-[#93000A]",
      };
    default:
      return {
        label: status.replaceAll("_", " "),
        classes: "bg-[#E7E9E2] dark:bg-[#171F3D] text-[#444935] dark:text-[#9EA8CC]",
      };
  }
}

function ownerInitials(nameOrEmail: string) {
  const parts = nameOrEmail.split(" ").filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0][0] || ""}${parts[1][0] || ""}`.toUpperCase();
  }
  return nameOrEmail.slice(0, 2).toUpperCase();
}

function buildDisputeHref(params: {
  page?: number;
  status?: "ALL" | OpenDisputeStatus;
  owner?: OwnerFilter;
  q?: string;
}) {
  const query = new URLSearchParams();

  if (params.page && params.page > 1) query.set("page", params.page.toString());
  if (params.status && params.status !== "ALL") query.set("status", params.status);
  if (params.owner && params.owner !== "ALL") query.set("owner", params.owner);
  if (params.q?.trim()) query.set("q", params.q.trim());

  const queryString = query.toString();
  return queryString ? `/dashboard/admin/disputes?${queryString}` : "/dashboard/admin/disputes";
}

export default async function AdminDisputesPage({
  searchParams,
}: {
  searchParams: Promise<{
    page?: string;
    status?: string;
    owner?: string;
    q?: string;
  }>;
}) {
  const session = await auth();
  if (!session?.user?.id) redirect("/session-expired");
  if (!hasAdminPermission(session.user.role, "DISPUTE_MANAGE")) redirect("/unauthorized");

  const params = await searchParams;
  const pageValue = Number.parseInt(params.page || "1", 10);
  const page = Number.isFinite(pageValue) && pageValue > 0 ? pageValue : 1;
  const rawStatus = params.status as DisputeStatus | undefined;
  const statusFilter = rawStatus && OPEN_DISPUTE_STATUS_SET.has(rawStatus) ? rawStatus : undefined;
  const rawOwnerFilter = params.owner as OwnerFilter | undefined;
  const ownerFilter: OwnerFilter =
    rawOwnerFilter && ["ALL", "MINE", "UNASSIGNED"].includes(rawOwnerFilter)
      ? rawOwnerFilter
      : "ALL";
  const q = (params.q || "").trim().slice(0, 80);

  const normalizedReasonCandidate = q.toUpperCase().replaceAll(" ", "_").replaceAll("-", "_");
  const reasonFilter = DISPUTE_REASON_SEARCH_VALUES.includes(normalizedReasonCandidate as DisputeReason)
    ? (normalizedReasonCandidate as DisputeReason)
    : undefined;

  const nowTs = new Date().getTime();
  const skip = (page - 1) * PAGE_SIZE;

  const where: Prisma.DisputeWhereInput = {
    status: statusFilter ? statusFilter : { in: OPEN_DISPUTE_STATUSES },
    ...(ownerFilter === "MINE"
      ? { assignedAdminId: session.user.id }
      : ownerFilter === "UNASSIGNED"
        ? { assignedAdminId: null }
        : {}),
    ...(q
      ? {
          OR: [
            { id: { contains: q, mode: "insensitive" } },
            { escrowId: { contains: q, mode: "insensitive" } },
            { openedById: { contains: q, mode: "insensitive" } },
            { description: { contains: q, mode: "insensitive" } },
            ...(reasonFilter ? [{ reason: reasonFilter }] : []),
            { escrow: { title: { contains: q, mode: "insensitive" } } },
            {
              openedBy: {
                OR: [
                  { name: { contains: q, mode: "insensitive" } },
                  { email: { contains: q, mode: "insensitive" } },
                ],
              },
            },
            {
              escrow: {
                OR: [
                  {
                    buyer: {
                      OR: [
                        { name: { contains: q, mode: "insensitive" } },
                        { email: { contains: q, mode: "insensitive" } },
                      ],
                    },
                  },
                  {
                    seller: {
                      OR: [
                        { name: { contains: q, mode: "insensitive" } },
                        { email: { contains: q, mode: "insensitive" } },
                      ],
                    },
                  },
                ],
              },
            },
          ],
        }
      : {}),
  };

  const dueSoon = new Date(nowTs + 4 * 60 * 60 * 1000);
  const slaRiskClauses: Prisma.DisputeWhereInput[] = [
    { status: "OPEN", firstResponseDueAt: { lte: dueSoon } },
    { status: "UNDER_REVIEW", resolutionDueAt: { lte: dueSoon } },
    { status: "EVIDENCE_REQUESTED", evidenceDueAt: { lte: dueSoon } },
    { status: "ESCALATED", resolutionDueAt: { lte: dueSoon } },
  ];

  const [disputes, total, highPriorityCount, slaRiskCount] = await Promise.all([
    db.dispute.findMany({
      where,
      include: {
        assignedAdmin: { select: { id: true, name: true, email: true } },
        escrow: {
          select: {
            id: true,
            amount: true,
            currency: true,
          },
        },
      },
      orderBy: [{ riskScore: "desc" }, { createdAt: "asc" }],
      skip,
      take: PAGE_SIZE,
    }),
    db.dispute.count({ where }),
    db.dispute.count({
      where: {
        AND: [
          where,
          {
            OR: [{ status: "ESCALATED" }, ...slaRiskClauses, { riskLevel: { in: ["HIGH", "CRITICAL"] } }],
          },
        ],
      },
    }),
    db.dispute.count({
      where: {
        AND: [where, { OR: slaRiskClauses }],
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
          <Link href="/dashboard/admin/kyc" className="admin-nav-link">
            <ShieldCheck className="h-5 w-5" />
            <span>KYC Queue</span>
          </Link>
          <Link
            href="/dashboard/admin/disputes"
            className="mr-4 flex items-center gap-3 rounded-r-full bg-[#C8F542] px-6 py-3 text-sm font-bold text-[#191C18] dark:text-[#EFF2EB]"
          >
            <Gavel className="h-5 w-5" />
            <span>Disputes</span>
          </Link>
          <Link href="/dashboard/admin/audit" className="admin-nav-link">
            <Settings2 className="h-5 w-5" />
            <span>Operations</span>
          </Link>
        </nav>

        <div className="mb-6 px-4">
          <Link
            href="/dashboard/admin/audit"
            className="flex w-full items-center justify-center rounded-full border border-[#C4C9AF] dark:border-[#2A3550]/30 bg-white dark:bg-[#111A42] py-3 text-sm font-bold text-[#444935] dark:text-[#9EA8CC] transition-colors hover:bg-[#E7E9E2] dark:bg-[#171F3D]"
          >
            Generate Report
          </Link>
        </div>

        <div className="mt-auto border-t border-[#C4C9AF] dark:border-[#2A3550]/25 pt-4">
          <div className="mb-2 flex items-center gap-3 px-6 py-4">
            <div className="flex h-10 w-10 items-center justify-center rounded-full bg-white dark:bg-[#111A42] text-sm font-bold text-[#191C18] dark:text-[#EFF2EB]">
              {session.user.name?.[0]?.toUpperCase() || "A"}
            </div>
            <div>
              <div className="text-xs font-bold text-[#191C18] dark:text-[#EFF2EB]">{session.user.name || "Admin"}</div>
              <div className="text-[10px] text-[#747963] dark:text-[#8B97B5]">System Controller</div>
            </div>
          </div>
          <Link href="/dashboard/settings" className="admin-nav-link !py-2">
            <ShieldCheck className="h-5 w-5" />
            <span>Help Center</span>
          </Link>
          <Link href="/auth/login" className="admin-nav-link !py-2 text-[#BA1A1A]">
            <LogOut className="h-5 w-5" />
            <span>Logout</span>
          </Link>
        </div>
      </aside>

      <main className="min-h-screen p-6 md:ml-64 md:p-8">
        <header className="flex flex-col gap-6 pb-8 md:flex-row md:items-end md:justify-between md:pt-8">
          <div className="max-w-2xl">
            <div className="mb-2 flex items-center gap-3">
              <span className="h-[2px] w-8 bg-[#006C52]" />
              <span className="text-[10px] font-bold uppercase tracking-[0.2em] text-[#006C52]">
                Resolution Center
              </span>
            </div>
            <h1 className="font-headline text-6xl font-extrabold tracking-tighter md:text-7xl">
              Dispute Triage
            </h1>
            <p className="mt-4 max-w-2xl text-lg leading-relaxed text-[#444935] dark:text-[#9EA8CC] md:text-2xl">
              Real-time oversight of escalated transactions. Maintain platform trust through swift
              intervention and neutral arbitration.
            </p>
          </div>
          <div className="flex items-center gap-4">
            <div className="text-right">
              <p className="text-[10px] font-bold uppercase tracking-[0.2em] text-[#747963] dark:text-[#8B97B5]">
                Active Admin
              </p>
              <p className="text-3xl font-bold tracking-tight">
                {session.user.name || "SureDeal Admin"}
              </p>
            </div>
            <div className="flex h-12 w-12 items-center justify-center rounded-full border-2 border-[#C8F542] bg-white dark:bg-[#111A42] text-xs font-bold">
              {session.user.name?.[0]?.toUpperCase() || "A"}
            </div>
          </div>
        </header>

        <section className="mb-12 grid grid-cols-1 gap-6 md:grid-cols-3">
          <div className="relative overflow-hidden rounded-3xl border-b-4 border-[#C8F542]/30 bg-white dark:bg-[#111A42] p-8 shadow-sm">
            <h3 className="text-[11px] font-bold uppercase tracking-[0.2em] text-[#747963] dark:text-[#8B97B5]">
              Total Open
            </h3>
            <div className="mt-5 flex items-end gap-2">
              <span className="font-headline text-7xl font-extrabold tracking-tighter">{total}</span>
              <span className="font-ledger text-lg font-bold text-[#006C52]">
                {total === 0 ? "0%" : "+12%"}
              </span>
            </div>
            <p className="mt-2 text-sm italic text-[#747963] dark:text-[#8B97B5]">Updated 2 minutes ago</p>
          </div>

          <div className="relative overflow-hidden rounded-3xl border-b-4 border-[#BA1A1A]/20 bg-white dark:bg-[#111A42] p-8 shadow-sm">
            <h3 className="text-[11px] font-bold uppercase tracking-[0.2em] text-[#747963] dark:text-[#8B97B5]">
              High Priority
            </h3>
            <div className="mt-5 flex items-end gap-2">
              <span className="font-headline text-7xl font-extrabold tracking-tighter text-[#BA1A1A]">
                {highPriorityCount}
              </span>
              <span className="font-ledger text-lg font-bold text-[#BA1A1A]">Critical</span>
            </div>
            <p className="mt-2 text-sm italic text-[#747963] dark:text-[#8B97B5]">Requires immediate action</p>
          </div>

          <div className="relative overflow-hidden rounded-3xl border-b-4 border-[#50DDB2]/25 bg-white dark:bg-[#111A42] p-8 shadow-sm">
            <h3 className="text-[11px] font-bold uppercase tracking-[0.2em] text-[#747963] dark:text-[#8B97B5]">
              SLA At Risk
            </h3>
            <div className="mt-5 flex items-end gap-2">
              <span className="font-headline text-7xl font-extrabold tracking-tighter">{slaRiskCount}</span>
              <span className="font-ledger text-lg font-bold text-[#444935] dark:text-[#9EA8CC]">&lt; 4h left</span>
            </div>
            <p className="mt-2 text-sm italic text-[#747963] dark:text-[#8B97B5]">Resolution target: 24h</p>
          </div>
        </section>

        <section className="mb-8">
          <form
            method="GET"
            className="flex flex-wrap items-center gap-4 rounded-3xl bg-[#EDEFE8] dark:bg-[#111A42] p-6"
          >
            <div className="relative min-w-[250px] flex-1">
              <Search className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-[#747963] dark:text-[#8B97B5]" />
              <input
                type="search"
                name="q"
                defaultValue={q}
                placeholder="Search Escrow ID, User, or Keyword..."
                className="w-full rounded-full border-none bg-white dark:bg-[#111A42] py-3 pl-11 pr-5 text-sm text-[#191C18] dark:text-[#EFF2EB] shadow-sm focus:ring-2 focus:ring-[#C8F542]"
              />
            </div>

            <div className="relative">
              <select
                name="owner"
                defaultValue={ownerFilter}
                className="appearance-none rounded-full border-none bg-white dark:bg-[#111A42] py-3 pl-5 pr-10 text-xs font-bold text-[#444935] dark:text-[#9EA8CC] shadow-sm focus:ring-2 focus:ring-[#C8F542]"
              >
                {OWNER_FILTERS.map((filterOption) => (
                  <option key={filterOption.value} value={filterOption.value}>
                    {filterOption.label}
                  </option>
                ))}
              </select>
              <ChevronDown className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#747963] dark:text-[#8B97B5]" />
            </div>

            <div className="relative">
              <select
                name="status"
                defaultValue={statusFilter || "ALL"}
                className="appearance-none rounded-full border-none bg-white dark:bg-[#111A42] py-3 pl-5 pr-10 text-xs font-bold text-[#444935] dark:text-[#9EA8CC] shadow-sm focus:ring-2 focus:ring-[#C8F542]"
              >
                {STATUS_FILTERS.map((filterOption) => (
                  <option key={filterOption.value} value={filterOption.value}>
                    {`Status: ${filterOption.label}`}
                  </option>
                ))}
              </select>
              <ChevronDown className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#747963] dark:text-[#8B97B5]" />
            </div>

            <button
              type="submit"
              className="inline-flex items-center gap-2 rounded-full bg-[#C8F542] px-7 py-3 text-xs font-bold uppercase tracking-widest text-[#566E00] transition-all hover:brightness-105"
            >
              <Filter className="h-4 w-4" />
              Apply
            </button>
          </form>
        </section>

        <section className="overflow-hidden rounded-[2.25rem] border border-[#C4C9AF] dark:border-[#2A3550]/20 bg-white dark:bg-[#111A42] shadow-sm">
          <div className="overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
            <table className="w-full border-collapse text-left">
              <thead>
                <tr className="border-b border-[#E1E3DD]">
                  <th className="px-6 py-5 text-[10px] font-bold uppercase tracking-[0.2em] text-[#444935] dark:text-[#9EA8CC]">
                    Dispute ID
                  </th>
                  <th className="px-6 py-5 text-[10px] font-bold uppercase tracking-[0.2em] text-[#444935] dark:text-[#9EA8CC]">
                    Escrow
                  </th>
                  <th className="px-6 py-5 text-[10px] font-bold uppercase tracking-[0.2em] text-[#444935] dark:text-[#9EA8CC]">
                    Assigned Owner
                  </th>
                  <th className="px-6 py-5 text-[10px] font-bold uppercase tracking-[0.2em] text-[#444935] dark:text-[#9EA8CC]">
                    Status
                  </th>
                  <th className="px-6 py-5 text-center text-[10px] font-bold uppercase tracking-[0.2em] text-[#444935] dark:text-[#9EA8CC]">
                    Age
                  </th>
                  <th className="px-6 py-5 text-center text-[10px] font-bold uppercase tracking-[0.2em] text-[#444935] dark:text-[#9EA8CC]">
                    Risk
                  </th>
                  <th className="px-6 py-5 text-[10px] font-bold uppercase tracking-[0.2em] text-[#444935] dark:text-[#9EA8CC]">
                    SLA Progress
                  </th>
                  <th className="px-6 py-5 text-right text-[10px] font-bold uppercase tracking-[0.2em] text-[#444935] dark:text-[#9EA8CC]">
                    Actions
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E1E3DD]">
                {disputes.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="px-6 py-8">
                      <EmptyStateCard
                        variant="no-results"
                        title="No disputes found"
                        description="No open disputes matched your current filters. Adjust status, owner, or search criteria."
                        primaryAction={{ label: "Clear Filters", href: "/dashboard/admin/disputes" }}
                        secondaryAction={{ label: "Open Escrows", href: "/dashboard/escrows" }}
                      />
                    </td>
                  </tr>
                ) : (
                  disputes.map((dispute) => {
                    const statusMeta = getStatusMeta(dispute.status);
                    const ageLabel = getAgeLabel(dispute.createdAt, nowTs);
                    const slaMeta = getSlaMeta({
                      status: dispute.status,
                      firstResponseDueAt: dispute.firstResponseDueAt,
                      evidenceDueAt: dispute.evidenceDueAt,
                      resolutionDueAt: dispute.resolutionDueAt,
                      nowTs,
                    });
                    const ownerLabel = dispute.assignedAdmin
                      ? dispute.assignedAdmin.name || dispute.assignedAdmin.email
                      : "Unassigned";

                    return (
                      <tr key={dispute.id} className="transition-colors hover:bg-[#F8FAF3] dark:bg-[#050813]/70">
                        <td className="px-6 py-6">
                          <Link
                            href={`/dashboard/admin/disputes/${dispute.id}`}
                            className="font-ledger text-2xl font-bold text-[#191C18] dark:text-[#EFF2EB] transition-colors hover:text-[#006C52]"
                          >
                            #{dispute.id.slice(0, 8)}
                          </Link>
                          {slaMeta.isCritical ? (
                            <div className="mt-1 flex items-center text-[10px] font-bold uppercase tracking-widest text-[#BA1A1A]">
                              High Priority
                            </div>
                          ) : null}
                        </td>

                        <td className="px-6 py-6">
                          <div className="flex flex-col">
                            <span className="font-ledger text-xs font-medium text-[#444935] dark:text-[#9EA8CC]">
                              {dispute.escrow.id}
                            </span>
                            <span className="text-3xl font-bold text-[#007459]">
                              {formatCurrency(dispute.escrow.amount, dispute.escrow.currency)}
                            </span>
                          </div>
                        </td>

                        <td className="px-6 py-6">
                          <div className="flex items-center gap-2">
                            <div className="flex h-6 w-6 items-center justify-center rounded-full bg-[#E1E3DD] dark:bg-[#1B2540] text-[10px] font-bold text-[#444935] dark:text-[#9EA8CC]">
                              {dispute.assignedAdmin ? ownerInitials(ownerLabel) : "?"}
                            </div>
                            <span
                              className={`text-sm ${
                                dispute.assignedAdmin ? "font-medium text-[#191C18] dark:text-[#EFF2EB]" : "italic text-[#747963] dark:text-[#8B97B5]"
                              }`}
                            >
                              {ownerLabel}
                            </span>
                          </div>
                        </td>

                        <td className="px-6 py-6">
                          <span
                            className={`rounded-full px-3 py-1 text-[10px] font-bold uppercase tracking-widest ${statusMeta.classes}`}
                          >
                            {statusMeta.label}
                          </span>
                        </td>

                        <td className="px-6 py-6 text-center">
                          <span className="font-ledger text-sm">{ageLabel}</span>
                        </td>

                        <td className="px-6 py-6 text-center">
                          <span
                            className={`rounded-full px-2 py-1 text-[10px] font-bold uppercase tracking-widest ${
                              dispute.riskLevel === "CRITICAL"
                                ? "bg-[#FFDAD6] text-[#BA1A1A]"
                                : dispute.riskLevel === "HIGH"
                                  ? "bg-[#FFE0B2] text-[#9A4D00]"
                                  : dispute.riskLevel === "MEDIUM"
                                    ? "bg-[#E7E9E2] dark:bg-[#171F3D] text-[#444935] dark:text-[#9EA8CC]"
                                    : "bg-[#85FB9A] text-[#007431]"
                            }`}
                          >
                            {dispute.riskLevel}
                          </span>
                          <div className="mt-1 text-[10px] text-[#747963] dark:text-[#8B97B5]">
                            {dispute.riskScore}/100
                          </div>
                        </td>

                        <td className="px-6 py-6">
                          <div className="h-1.5 w-32 overflow-hidden rounded-full bg-[#E1E3DD] dark:bg-[#1B2540]">
                            <div
                              className={`h-full rounded-full ${slaMeta.toneBarClass}`}
                              style={{ width: `${slaMeta.elapsedPercent}%` }}
                            />
                          </div>
                          <span className={`mt-1 block text-[10px] font-bold ${slaMeta.toneTextClass}`}>
                            {slaMeta.toneLabel}
                          </span>
                        </td>

                        <td className="px-6 py-6 text-right">
                          <AdminDisputeTriageActions
                            disputeId={dispute.id}
                            currentAdminId={session.user.id}
                            assignedAdminId={dispute.assignedAdmin?.id ?? null}
                            currentStatus={dispute.status as OpenDisputeStatus}
                          />
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>

          <footer className="flex items-center justify-between border-t border-[#E1E3DD] bg-[#F8FAF3] dark:bg-[#050813]/50 px-6 py-4">
            <span className="text-sm text-[#444935] dark:text-[#9EA8CC]">
              Showing {start} - {end} of {total} disputes
            </span>
            <div className="flex items-center gap-2">
              {page > 1 ? (
                <Link
                  href={buildDisputeHref({
                    page: page - 1,
                    status: (statusFilter as OpenDisputeStatus | undefined) ?? "ALL",
                    owner: ownerFilter,
                    q,
                  })}
                  className="flex h-8 w-8 items-center justify-center rounded-lg text-[#444935] dark:text-[#9EA8CC] transition-colors hover:bg-[#E7E9E2] dark:bg-[#171F3D]"
                >
                  <ChevronLeft className="h-4 w-4" />
                </Link>
              ) : (
                <span className="flex h-8 w-8 items-center justify-center rounded-lg text-[#A0A49A]">
                  <ChevronLeft className="h-4 w-4" />
                </span>
              )}

              {pageNumbers.map((pageNum) => (
                <Link
                  key={pageNum}
                  href={buildDisputeHref({
                    page: pageNum,
                    status: (statusFilter as OpenDisputeStatus | undefined) ?? "ALL",
                    owner: ownerFilter,
                    q,
                  })}
                  className={`flex h-8 min-w-8 items-center justify-center rounded-full px-3 text-sm font-bold ${
                    pageNum === page
                      ? "bg-[#C8F542] text-[#566E00]"
                      : "text-[#191C18] dark:text-[#EFF2EB] transition-colors hover:bg-[#E7E9E2] dark:bg-[#171F3D]"
                  }`}
                >
                  {pageNum}
                </Link>
              ))}

              {page < totalPages ? (
                <Link
                  href={buildDisputeHref({
                    page: page + 1,
                    status: (statusFilter as OpenDisputeStatus | undefined) ?? "ALL",
                    owner: ownerFilter,
                    q,
                  })}
                  className="flex h-8 w-8 items-center justify-center rounded-lg text-[#444935] dark:text-[#9EA8CC] transition-colors hover:bg-[#E7E9E2] dark:bg-[#171F3D]"
                >
                  <ChevronRight className="h-4 w-4" />
                </Link>
              ) : (
                <span className="flex h-8 w-8 items-center justify-center rounded-lg text-[#A0A49A]">
                  <ChevronRight className="h-4 w-4" />
                </span>
              )}
            </div>
          </footer>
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


