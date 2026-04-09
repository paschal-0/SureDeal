import Link from "next/link";
import { redirect } from "next/navigation";
import { Prisma } from "@prisma/client";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { hasAdminPermission } from "@/lib/rbac";
import { EmptyStateCard } from "@/app/_components/empty-states";
import {
  Activity,
  AlertCircle,
  BadgeHelp,
  CalendarDays,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Download,
  Gavel,
  LayoutDashboard,
  LogOut,
  ReceiptText,
  Settings2,
  ShieldCheck,
  Target,
  UserCircle2,
  Wallet,
} from "lucide-react";

const PAGE_SIZE = 50;

function parseDateFilter(value: string | undefined, endOfDay: boolean) {
  if (!value) return undefined;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;

  const parsed = new Date(
    endOfDay ? `${value}T23:59:59.999Z` : `${value}T00:00:00.000Z`
  );
  if (Number.isNaN(parsed.getTime())) return null;
  return parsed;
}

function buildAuditHref(params: {
  page?: number;
  action?: string;
  actorId?: string;
  targetType?: string;
  q?: string;
  from?: string;
  to?: string;
}) {
  const query = new URLSearchParams();

  if (params.page && params.page > 1) query.set("page", params.page.toString());
  if (params.action?.trim()) query.set("action", params.action.trim());
  if (params.actorId?.trim()) query.set("actorId", params.actorId.trim());
  if (params.targetType?.trim()) query.set("targetType", params.targetType.trim());
  if (params.q?.trim()) query.set("q", params.q.trim());
  if (params.from) query.set("from", params.from);
  if (params.to) query.set("to", params.to);

  const queryString = query.toString();
  return queryString ? `/dashboard/admin/audit?${queryString}` : "/dashboard/admin/audit";
}

function csvEscape(value: string) {
  if (/[",\n]/.test(value)) return `"${value.replace(/"/g, '""')}"`;
  return value;
}

function actorInitials(nameOrEmail: string) {
  const normalized = nameOrEmail.trim();
  if (!normalized) return "SY";
  const parts = normalized.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0][0] || ""}${parts[1][0] || ""}`.toUpperCase();
  }
  return normalized.slice(0, 2).toUpperCase();
}

function getActionBadge(action: string) {
  if (/funded|completed|approved|raised|verify|verified|release|refund/i.test(action)) {
    return "bg-[#85FB9A] text-[#007431]";
  }
  if (/denied|failed|rejected|blocked|flag/i.test(action)) {
    return "bg-[#FFDAD6] text-[#93000A]";
  }
  if (/scan|sync|queue|pending|system/i.test(action)) {
    return "bg-[#E1E3DD] dark:bg-[#1B2540] text-[#444935] dark:text-[#9EA8CC]";
  }
  return "bg-[#73FCCF] text-[#007459]";
}

function getAuditStatus(action: string) {
  if (/denied|failed|rejected|blocked|flag/i.test(action)) {
    return {
      label: "Flagged",
      classes: "text-[#BA1A1A]",
      icon: <AlertCircle className="h-4 w-4" />,
    };
  }
  if (/scan|sync|queue|pending|system/i.test(action)) {
    return {
      label: "Pending",
      classes: "text-[#747963] dark:text-[#8B97B5]",
      icon: <Activity className="h-4 w-4" />,
    };
  }
  if (/kyc.*verify|verified/i.test(action)) {
    return {
      label: "Verified",
      classes: "text-[#007431]",
      icon: <ShieldCheck className="h-4 w-4" />,
    };
  }
  return {
    label: "Success",
    classes: "text-[#3ECFA5]",
    icon: <ShieldCheck className="h-4 w-4" />,
  };
}

export default async function AdminAuditPage({
  searchParams,
}: {
  searchParams: Promise<{
    action?: string;
    actorId?: string;
    targetType?: string;
    q?: string;
    page?: string;
    from?: string;
    to?: string;
  }>;
}) {
  const session = await auth();
  if (!session?.user?.id) redirect("/session-expired");
  if (!hasAdminPermission(session.user.role, "AUDIT_READ")) redirect("/unauthorized");

  const params = await searchParams;
  const pageValue = Number.parseInt(params.page || "1", 10);
  const page = Number.isFinite(pageValue) && pageValue > 0 ? pageValue : 1;
  const action = (params.action || "").trim().slice(0, 80);
  const actorId = (params.actorId || "").trim().slice(0, 80);
  const targetType = (params.targetType || "").trim().slice(0, 80);
  const q = (params.q || "").trim().slice(0, 80);
  const from = params.from || "";
  const to = params.to || "";
  const fromDate = parseDateFilter(params.from, false);
  const toDate = parseDateFilter(params.to, true);
  const hasInvalidDate =
    (Boolean(params.from) && !fromDate) ||
    (Boolean(params.to) && !toDate) ||
    Boolean(fromDate && toDate && fromDate > toDate);

  const where: Prisma.AdminAuditLogWhereInput = {
    ...(action ? { action } : {}),
    ...(actorId ? { actorId } : {}),
    ...(targetType ? { targetType } : {}),
    ...(!hasInvalidDate && (fromDate || toDate)
      ? {
          createdAt: {
            ...(fromDate ? { gte: fromDate } : {}),
            ...(toDate ? { lte: toDate } : {}),
          },
        }
      : {}),
    ...(q
      ? {
          OR: [
            { action: { contains: q, mode: "insensitive" } },
            { targetType: { contains: q, mode: "insensitive" } },
            { targetId: { contains: q, mode: "insensitive" } },
            { ipAddress: { contains: q, mode: "insensitive" } },
            {
              actor: {
                OR: [
                  { name: { contains: q, mode: "insensitive" } },
                  { email: { contains: q, mode: "insensitive" } },
                ],
              },
            },
          ],
        }
      : {}),
  };

  const hasActiveFilters = Boolean(action || actorId || targetType || q || from || to);
  const skip = (page - 1) * PAGE_SIZE;

  const [logs, total, actionOptions] = await Promise.all([
    db.adminAuditLog.findMany({
      where,
      include: {
        actor: {
          select: {
            name: true,
            email: true,
          },
        },
      },
      orderBy: { createdAt: "desc" },
      skip,
      take: PAGE_SIZE,
    }),
    db.adminAuditLog.count({ where }),
    db.adminAuditLog.findMany({
      select: { action: true },
      distinct: ["action"],
      orderBy: { action: "asc" },
      take: 100,
    }),
  ]);

  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const start = total === 0 ? 0 : (page - 1) * PAGE_SIZE + 1;
  const end = total === 0 ? 0 : Math.min(page * PAGE_SIZE, total);
  const actionValues = actionOptions.map((item) => item.action);

  const pageNumbers = Array.from({ length: Math.min(totalPages, 3) }, (_, idx) => {
    const startPage = Math.max(1, Math.min(totalPages - 2, page - 1));
    return startPage + idx;
  }).filter((value, idx, arr) => value >= 1 && value <= totalPages && arr.indexOf(value) === idx);

  const csvHeader = ["timestamp", "actor", "action", "target", "ip", "status"];
  const csvRows = logs.map((log) => {
    const actorLabel = log.actor
      ? `${log.actor.name || "Admin"} (${log.actor.email})`
      : "System / Cron";
    const targetLabel = `${log.targetType || "N/A"} ${log.targetId || ""}`.trim();
    const status = getAuditStatus(log.action).label;
    return [
      new Date(log.createdAt).toISOString(),
      actorLabel,
      log.action,
      targetLabel,
      log.ipAddress || "Internal Route",
      status,
    ];
  });
  const csvContent = [csvHeader, ...csvRows]
    .map((row) => row.map((cell) => csvEscape(cell)).join(","))
    .join("\n");
  const exportHref = `data:text/csv;charset=utf-8,${encodeURIComponent(csvContent)}`;

  return (
    <div className="relative min-h-screen bg-[#F8FAF3] dark:bg-[#050813] text-[#191C18] dark:text-[#EFF2EB]">
      <aside className="fixed left-0 top-0 z-40 hidden h-screen w-64 flex-col bg-[#F2F4ED] dark:bg-[#0B1227] py-6 md:flex">
        <div className="px-6 py-8 text-3xl font-bold tracking-tighter">SureDeal Admin</div>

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
          <Link href="/dashboard/admin/disputes" className="admin-nav-link">
            <Gavel className="h-5 w-5" />
            <span>Disputes</span>
          </Link>
          <Link
            href="/dashboard/admin/audit"
            className="mr-4 flex items-center gap-3 rounded-r-full bg-[#C8F542] px-6 py-3 text-sm font-bold text-[#191C18] dark:text-[#EFF2EB]"
          >
            <Settings2 className="h-5 w-5" />
            <span>Operations</span>
          </Link>
        </nav>

        <div className="mb-6 px-4">
          <a
            href={exportHref}
            download={`audit-log-page-${page}.csv`}
            className="flex w-full items-center justify-center gap-2 rounded-full bg-[#C8F542] py-3 font-bold text-[#566E00] transition-opacity hover:opacity-90"
          >
            <Download className="h-4 w-4" />
            Generate Report
          </a>
        </div>

        <div className="mt-auto border-t border-[#C4C9AF] dark:border-[#2A3550]/25 pt-4">
          <div className="mb-2 flex items-center gap-3 px-6 py-4">
            <div className="flex h-10 w-10 items-center justify-center rounded-full bg-white dark:bg-[#111A42] text-sm font-bold text-[#191C18] dark:text-[#EFF2EB]">
              {session.user.name?.[0]?.toUpperCase() || "A"}
            </div>
            <div>
              <div className="text-xs font-bold text-[#191C18] dark:text-[#EFF2EB]">Admin Avatar</div>
              <div className="text-[10px] text-[#747963] dark:text-[#8B97B5]">System Controller</div>
            </div>
          </div>
          <Link href="/dashboard/settings" className="admin-nav-link !py-2">
            <BadgeHelp className="h-5 w-5" />
            <span>Help Center</span>
          </Link>
          <Link href="/auth/login" className="admin-nav-link !py-2">
            <LogOut className="h-5 w-5" />
            <span>Logout</span>
          </Link>
        </div>
      </aside>

      <main className="min-h-screen p-6 md:ml-64 md:p-8">
        <header className="mb-12 flex flex-col justify-between gap-6 md:flex-row md:items-end">
          <div>
            <h1 className="font-headline text-6xl font-extrabold tracking-tighter md:text-7xl">Audit Log</h1>
            <p className="mt-2 max-w-xl text-2xl font-medium text-[#444935] dark:text-[#9EA8CC] md:text-4xl">
              Comprehensive system history and action compliance record for regulatory reporting.
            </p>
          </div>
          <div className="flex items-center gap-2 rounded-2xl border border-[#C4C9AF] dark:border-[#2A3550]/20 bg-[#F2F4ED] dark:bg-[#0B1227] px-4 py-2">
            <Activity className="h-5 w-5 text-[#006C52]" />
            <span className="font-ledger text-sm font-medium">Real-time sync: Active</span>
          </div>
        </header>

        <form
          method="GET"
          className="mb-8 grid grid-cols-1 gap-6 rounded-3xl border border-[#C4C9AF] dark:border-[#2A3550]/20 bg-[#F2F4ED] dark:bg-[#0B1227] p-6 md:grid-cols-4"
        >
          <div className="flex flex-col gap-2">
            <label className="px-1 text-[10px] font-bold uppercase tracking-[0.2em] text-[#747963] dark:text-[#8B97B5]">
              Actor (User ID)
            </label>
            <div className="relative">
              <UserCircle2 className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#747963] dark:text-[#8B97B5]" />
              <input
                type="text"
                name="actorId"
                defaultValue={actorId}
                placeholder="UID-000000"
                className="w-full rounded-2xl border-none bg-white dark:bg-[#111A42] pl-10 text-sm focus:ring-2 focus:ring-[#C8F542]"
              />
            </div>
          </div>

          <div className="flex flex-col gap-2">
            <label className="px-1 text-[10px] font-bold uppercase tracking-[0.2em] text-[#747963] dark:text-[#8B97B5]">
              Action Type
            </label>
            <div className="relative">
              <select
                name="action"
                defaultValue={action}
                className="w-full appearance-none rounded-2xl border-none bg-white dark:bg-[#111A42] px-4 text-sm focus:ring-2 focus:ring-[#C8F542]"
              >
                <option value="">All Actions</option>
                {actionValues.map((value) => (
                  <option key={value} value={value}>
                    {value.replace(/_/g, " ")}
                  </option>
                ))}
              </select>
              <ChevronDown className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#747963] dark:text-[#8B97B5]" />
            </div>
          </div>

          <div className="flex flex-col gap-2">
            <label className="px-1 text-[10px] font-bold uppercase tracking-[0.2em] text-[#747963] dark:text-[#8B97B5]">
              Target (ID)
            </label>
            <div className="relative">
              <Target className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#747963] dark:text-[#8B97B5]" />
              <input
                type="text"
                name="q"
                defaultValue={q}
                placeholder="ESC-000000"
                className="w-full rounded-2xl border-none bg-white dark:bg-[#111A42] pl-10 text-sm focus:ring-2 focus:ring-[#C8F542]"
              />
            </div>
          </div>

          <div className="flex flex-col gap-2">
            <label className="px-1 text-[10px] font-bold uppercase tracking-[0.2em] text-[#747963] dark:text-[#8B97B5]">
              Date Range
            </label>
            <div className="grid grid-cols-2 gap-2">
              <div className="relative">
                <CalendarDays className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#747963] dark:text-[#8B97B5]" />
                <input
                  type="date"
                  name="from"
                  defaultValue={from}
                  className="w-full rounded-2xl border-none bg-white dark:bg-[#111A42] pl-10 text-sm focus:ring-2 focus:ring-[#C8F542]"
                />
              </div>
              <input
                type="date"
                name="to"
                defaultValue={to}
                className="w-full rounded-2xl border-none bg-white dark:bg-[#111A42] px-3 text-sm focus:ring-2 focus:ring-[#C8F542]"
              />
            </div>
          </div>

          {targetType ? <input type="hidden" name="targetType" value={targetType} /> : null}

          <div className="md:col-span-4 flex flex-wrap items-center gap-3">
            <button
              type="submit"
              className="rounded-full bg-[#C8F542] px-5 py-2 text-sm font-bold text-[#566E00] transition-opacity hover:opacity-90"
            >
              Apply Filters
            </button>
            <Link
              href="/dashboard/admin/audit"
              className="rounded-full border border-[#C4C9AF] dark:border-[#2A3550] bg-white dark:bg-[#111A42] px-5 py-2 text-sm font-bold text-[#444935] dark:text-[#9EA8CC] transition-colors hover:bg-[#F2F4ED] dark:bg-[#0B1227]"
            >
              Clear All
            </Link>
            {hasInvalidDate ? (
              <span className="text-xs font-medium text-[#93000A]">
                Invalid date range ignored. Use valid dates where From is not after To.
              </span>
            ) : null}
          </div>
        </form>

        <div className="overflow-hidden rounded-3xl border border-[#C4C9AF] dark:border-[#2A3550]/20 bg-white dark:bg-[#111A42] shadow-sm">
          <div className="overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
            <table className="w-full border-collapse text-left">
              <thead className="sticky top-0 z-10 bg-[#E7E9E2] dark:bg-[#171F3D]">
                <tr>
                  <th className="px-6 py-4 text-[11px] font-bold uppercase tracking-[0.2em] text-[#444935] dark:text-[#9EA8CC]">Timestamp</th>
                  <th className="px-6 py-4 text-[11px] font-bold uppercase tracking-[0.2em] text-[#444935] dark:text-[#9EA8CC]">Actor</th>
                  <th className="px-6 py-4 text-[11px] font-bold uppercase tracking-[0.2em] text-[#444935] dark:text-[#9EA8CC]">Action</th>
                  <th className="px-6 py-4 text-[11px] font-bold uppercase tracking-[0.2em] text-[#444935] dark:text-[#9EA8CC]">Target</th>
                  <th className="px-6 py-4 text-[11px] font-bold uppercase tracking-[0.2em] text-[#444935] dark:text-[#9EA8CC]">IP / Location</th>
                  <th className="px-6 py-4 text-right text-[11px] font-bold uppercase tracking-[0.2em] text-[#444935] dark:text-[#9EA8CC]">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#C4C9AF]/15">
                {logs.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-6 py-8">
                      <EmptyStateCard
                        variant={hasActiveFilters ? "no-results" : "no-records"}
                        title={hasActiveFilters ? "No audit records found" : "No audit records yet"}
                        description={
                          hasActiveFilters
                            ? "No audit records matched your current filters. Try broadening the query window."
                            : "No audit records have been captured yet for this environment."
                        }
                        primaryAction={{
                          label: hasActiveFilters ? "Clear Filters" : "Refresh",
                          href: "/dashboard/admin/audit",
                        }}
                        secondaryAction={{ label: "Open Operations", href: "/dashboard/admin/operations" }}
                      />
                    </td>
                  </tr>
                ) : (
                  logs.map((log) => {
                    const actorLabel = log.actor
                      ? log.actor.name || log.actor.email
                      : "System";
                    const actorTag = log.actor
                      ? log.actor.email || log.actor.name || "UID-UNKNOWN"
                      : "UID-SYSTEM";
                    const status = getAuditStatus(log.action);
                    const metadata =
                      log.metadata && typeof log.metadata === "object"
                        ? (log.metadata as Record<string, unknown>)
                        : null;
                    const ip = log.ipAddress || (typeof metadata?.ipAddress === "string" ? metadata.ipAddress : null);
                    const location =
                      typeof metadata?.location === "string"
                        ? metadata.location
                        : typeof metadata?.geo === "string"
                          ? metadata.geo
                          : "Cloud-West-1";

                    return (
                      <tr key={log.id} className="transition-colors hover:bg-[#F2F4ED] dark:bg-[#0B1227]/50">
                        <td className="px-6 py-5">
                          <div className="font-ledger text-xs text-[#191C18] dark:text-[#EFF2EB]">
                            {new Intl.DateTimeFormat("en-US", {
                              year: "numeric",
                              month: "2-digit",
                              day: "2-digit",
                            })
                              .format(log.createdAt)
                              .replace(/\//g, ".")}
                          </div>
                          <div className="font-ledger text-[10px] text-[#747963] dark:text-[#8B97B5]">
                            {new Intl.DateTimeFormat("en-US", {
                              hour: "2-digit",
                              minute: "2-digit",
                              second: "2-digit",
                              hour12: false,
                            }).format(log.createdAt)}
                          </div>
                        </td>
                        <td className="px-6 py-5">
                          <div className="flex items-center gap-2">
                            <span className="flex h-6 w-6 items-center justify-center rounded-full bg-[#73FCCF] text-[10px] font-bold text-[#007459]">
                              {actorInitials(actorLabel)}
                            </span>
                            <span className="font-ledger text-xs font-medium text-[#191C18] dark:text-[#EFF2EB]">
                              {actorTag}
                            </span>
                          </div>
                        </td>
                        <td className="px-6 py-5">
                          <span
                            className={`rounded-full px-2 py-1 text-[10px] font-bold uppercase ${getActionBadge(
                              log.action
                            )}`}
                          >
                            {log.action.replace(/_/g, " ")}
                          </span>
                        </td>
                        <td className="px-6 py-5">
                          {log.targetId ? (
                            <span className="font-ledger text-xs text-[#006C52] underline decoration-dotted">
                              {log.targetId}
                            </span>
                          ) : (
                            <span className="font-ledger text-xs text-[#747963] dark:text-[#8B97B5]">
                              {log.targetType || "N/A"}
                            </span>
                          )}
                        </td>
                        <td className="px-6 py-5">
                          <div className="font-ledger text-xs text-[#191C18] dark:text-[#EFF2EB]">{ip || "Internal Route"}</div>
                          <div className="text-[10px] text-[#747963] dark:text-[#8B97B5]">{ip ? location : "Internal Route"}</div>
                        </td>
                        <td className="px-6 py-5 text-right">
                          <div className={`inline-flex items-center gap-1.5 ${status.classes}`}>
                            {status.icon}
                            <span className="text-xs font-bold uppercase">{status.label}</span>
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>

          <footer className="flex items-center justify-between border-t border-[#C4C9AF] dark:border-[#2A3550]/20 bg-[#F2F4ED] dark:bg-[#0B1227] px-6 py-4">
            <div className="text-xs font-medium text-[#444935] dark:text-[#9EA8CC]">
              Showing <span className="font-ledger font-bold">{start}</span> -{" "}
              <span className="font-ledger font-bold">{end}</span> of{" "}
              <span className="font-ledger font-bold">{total}</span> entries
            </div>
            <div className="flex items-center gap-2">
              {page > 1 ? (
                <Link
                  href={buildAuditHref({
                    page: page - 1,
                    action,
                    actorId,
                    targetType,
                    q,
                    ...(hasInvalidDate ? {} : { from, to }),
                  })}
                  className="flex h-8 w-8 items-center justify-center rounded-full border border-[#C4C9AF] dark:border-[#2A3550]/20 bg-white dark:bg-[#111A42] transition-colors hover:bg-[#C8F542]"
                >
                  <ChevronLeft className="h-4 w-4" />
                </Link>
              ) : (
                <span className="flex h-8 w-8 items-center justify-center rounded-full border border-[#C4C9AF] dark:border-[#2A3550]/20 bg-white dark:bg-[#111A42] text-[#A0A49A]">
                  <ChevronLeft className="h-4 w-4" />
                </span>
              )}

              {pageNumbers.map((pageNum) => (
                <Link
                  key={pageNum}
                  href={buildAuditHref({
                    page: pageNum,
                    action,
                    actorId,
                    targetType,
                    q,
                    ...(hasInvalidDate ? {} : { from, to }),
                  })}
                  className={`flex h-8 min-w-8 items-center justify-center rounded-full px-3 text-xs font-bold ${
                    pageNum === page
                      ? "bg-[#C8F542] text-[#566E00]"
                      : "bg-white dark:bg-[#111A42] text-[#191C18] dark:text-[#EFF2EB] transition-colors hover:bg-[#E7E9E2] dark:bg-[#171F3D]"
                  }`}
                >
                  {pageNum}
                </Link>
              ))}

              {page < totalPages ? (
                <Link
                  href={buildAuditHref({
                    page: page + 1,
                    action,
                    actorId,
                    targetType,
                    q,
                    ...(hasInvalidDate ? {} : { from, to }),
                  })}
                  className="flex h-8 w-8 items-center justify-center rounded-full border border-[#C4C9AF] dark:border-[#2A3550]/20 bg-white dark:bg-[#111A42] transition-colors hover:bg-[#C8F542]"
                >
                  <ChevronRight className="h-4 w-4" />
                </Link>
              ) : (
                <span className="flex h-8 w-8 items-center justify-center rounded-full border border-[#C4C9AF] dark:border-[#2A3550]/20 bg-white dark:bg-[#111A42] text-[#A0A49A]">
                  <ChevronRight className="h-4 w-4" />
                </span>
              )}
            </div>
          </footer>
        </div>

        <div className="fixed bottom-10 right-10 hidden md:block">
          <a
            href={exportHref}
            download={`audit-log-page-${page}.csv`}
            className="flex items-center gap-3 rounded-full bg-[#C8F542] p-5 pr-7 font-bold text-[#191C18] dark:text-[#EFF2EB] shadow-2xl transition-all hover:scale-105"
          >
            <Download className="h-5 w-5" />
            <span className="text-sm tracking-tight">Export Data</span>
          </a>
        </div>
      </main>

      <div className="pointer-events-none fixed inset-0 -z-10 overflow-hidden">
        <div className="absolute -right-1/4 -top-1/4 h-[600px] w-[600px] rounded-full bg-[#C8F542]/10 blur-[120px]" />
        <div className="absolute -bottom-1/4 -left-1/4 h-[600px] w-[600px] rounded-full bg-[#73FCCF]/10 blur-[120px]" />
      </div>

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


