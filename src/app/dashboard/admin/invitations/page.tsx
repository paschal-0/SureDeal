import Link from "next/link";
import { redirect } from "next/navigation";
import { AdminInvitationStatus, Prisma, UserRole } from "@prisma/client";
import { Bell, CalendarDays, ChevronLeft, ChevronRight, Plus, Search, Settings } from "lucide-react";
import { EmptyStateCard } from "@/app/_components/empty-states";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { invitationRoleLabel } from "@/lib/admin-invitations";
import { hasAdminPermission, hasAdminRole } from "@/lib/rbac";
import { InvitationActionsClient } from "./actions-client";

const PAGE_SIZE = 20;

type StatusFilter = "ALL" | AdminInvitationStatus;
type RoleFilter = "ALL" | "TRUST_ADMIN" | "OPS_ADMIN" | "SUPER_ADMIN";

function parseStatus(value?: string): StatusFilter {
  if (
    value === AdminInvitationStatus.PENDING ||
    value === AdminInvitationStatus.ACCEPTED ||
    value === AdminInvitationStatus.EXPIRED ||
    value === AdminInvitationStatus.REVOKED
  ) {
    return value;
  }
  return "ALL";
}

function parseRole(value?: string): RoleFilter {
  if (value === UserRole.TRUST_ADMIN) return UserRole.TRUST_ADMIN;
  if (value === UserRole.OPS_ADMIN) return UserRole.OPS_ADMIN;
  if (value === UserRole.SUPER_ADMIN) return UserRole.SUPER_ADMIN;
  return "ALL";
}

function parseWindowDays(value?: string): number | null {
  if (!value) return null;
  const parsed = Number.parseInt(value, 10);
  if (!Number.isFinite(parsed) || parsed <= 0) return null;
  return Math.min(parsed, 365);
}

function formatDate(value: Date) {
  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "2-digit",
    year: "numeric",
  }).format(value);
}

function formatDateTime(value: Date) {
  return new Intl.DateTimeFormat("en-US", {
    month: "2-digit",
    day: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(value);
}

function statusPill(status: AdminInvitationStatus) {
  if (status === AdminInvitationStatus.PENDING) return "bg-[#C8F542]/20 text-[#566E00]";
  if (status === AdminInvitationStatus.ACCEPTED) return "bg-[#85FB9A]/30 text-[#007431]";
  if (status === AdminInvitationStatus.EXPIRED) return "bg-[#E1E3DD] dark:bg-[#1B2540]/40 text-[#747963] dark:text-[#8B97B5]";
  return "bg-[#FFDAD6]/40 text-[#93000A]";
}

function rolePill(role: UserRole) {
  if (role === UserRole.TRUST_ADMIN) return "bg-[#E7E9E2] dark:bg-[#171F3D] text-[#444935] dark:text-[#9EA8CC] dark:text-[#AAB3C8]";
  if (role === UserRole.OPS_ADMIN) return "bg-[#85FB9A]/35 text-[#007431]";
  return "bg-[#FFDAD6]/35 text-[#93000A]";
}

function initials(name: string) {
  const parts = name.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  return name.slice(0, 2).toUpperCase();
}

function buildHref(params: {
  page?: number;
  q?: string;
  status?: StatusFilter;
  role?: RoleFilter;
  windowDays?: number | null;
}) {
  const query = new URLSearchParams();
  if (params.page && params.page > 1) query.set("page", params.page.toString());
  if (params.q?.trim()) query.set("q", params.q.trim());
  if (params.status && params.status !== "ALL") query.set("status", params.status);
  if (params.role && params.role !== "ALL") query.set("role", params.role);
  if (params.windowDays) query.set("window", String(params.windowDays));
  const qs = query.toString();
  return qs ? `/dashboard/admin/invitations?${qs}` : "/dashboard/admin/invitations";
}

function relativeExpiry(expiresAt: Date) {
  const now = Date.now();
  const diffMs = expiresAt.getTime() - now;
  if (diffMs <= 0) return "Expired";
  const diffHours = Math.floor(diffMs / (1000 * 60 * 60));
  if (diffHours < 24) return `In ${diffHours}h`;
  const diffDays = Math.floor(diffHours / 24);
  return `In ${diffDays}d`;
}

export default async function AdminInvitationsQueuePage({
  searchParams,
}: {
  searchParams: Promise<{
    page?: string;
    q?: string;
    status?: string;
    role?: string;
    window?: string;
  }>;
}) {
  const session = await auth();
  if (!session?.user?.id) redirect("/session-expired");
  if (!hasAdminRole(session.user.role)) redirect("/unauthorized");

  const canManageInvitations = hasAdminPermission(
    session.user.role,
    "MANAGE_INVITATIONS"
  );
  if (!canManageInvitations) {
    return (
      <div className="min-h-screen bg-[#F8FAF3] dark:bg-[#050813] dark:bg-[#0B1020] p-6 md:p-10">
        <EmptyStateCard
          variant="no-permission"
          title="No permission to manage invitation queue"
          description="Your current role can view IAM dashboards but cannot manage admin invitations."
          primaryAction={{ label: "Return to Allowed Area", href: "/dashboard/admin/operations" }}
          secondaryAction={{ label: "Back to Users", href: "/dashboard/admin/users" }}
        />
      </div>
    );
  }

  await db.adminInvitation.updateMany({
    where: {
      status: AdminInvitationStatus.PENDING,
      expiresAt: { lte: new Date() },
    },
    data: { status: AdminInvitationStatus.EXPIRED },
  });

  const params = await searchParams;
  const pageRaw = Number.parseInt(params.page || "1", 10);
  const page = Number.isFinite(pageRaw) && pageRaw > 0 ? pageRaw : 1;
  const statusFilter = parseStatus(params.status);
  const roleFilter = parseRole(params.role);
  const windowDays = parseWindowDays(params.window);
  const q = (params.q || "").trim().slice(0, 120);
  const now = new Date();

  const whereParts: Prisma.AdminInvitationWhereInput[] = [];
  if (statusFilter !== "ALL") whereParts.push({ status: statusFilter });
  if (roleFilter !== "ALL") whereParts.push({ targetRole: roleFilter });
  if (windowDays) {
    whereParts.push({
      createdAt: {
        gte: new Date(now.getTime() - windowDays * 24 * 60 * 60 * 1000),
      },
    });
  }
  if (q) {
    whereParts.push({
      OR: [
        { id: { contains: q, mode: "insensitive" } },
        { inviteeEmail: { contains: q, mode: "insensitive" } },
        { invitedBy: { name: { contains: q, mode: "insensitive" } } },
        { invitedBy: { email: { contains: q, mode: "insensitive" } } },
      ],
    });
  }

  const where: Prisma.AdminInvitationWhereInput =
    whereParts.length > 0 ? { AND: whereParts } : {};

  const [rows, total, pending, revoked, accepted] = await Promise.all([
    db.adminInvitation.findMany({
      where,
      orderBy: [{ createdAt: "desc" }],
      skip: (page - 1) * PAGE_SIZE,
      take: PAGE_SIZE,
      include: {
        invitedBy: {
          select: {
            name: true,
            email: true,
          },
        },
      },
    }),
    db.adminInvitation.count({ where }),
    db.adminInvitation.count({
      where: {
        status: AdminInvitationStatus.PENDING,
        expiresAt: { gt: new Date() },
      },
    }),
    db.adminInvitation.count({ where: { status: AdminInvitationStatus.REVOKED } }),
    db.adminInvitation.count({ where: { status: AdminInvitationStatus.ACCEPTED } }),
  ]);

  const activeLinks = pending;
  const acceptanceRate = total > 0 ? Math.round((accepted / total) * 100) : 0;
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const start = total === 0 ? 0 : (safePage - 1) * PAGE_SIZE + 1;
  const end = total === 0 ? 0 : Math.min(safePage * PAGE_SIZE, total);
  const pageNumbers = Array.from({ length: Math.min(totalPages, 3) }, (_, idx) => {
    const startPage = Math.max(1, Math.min(totalPages - 2, safePage - 1));
    return startPage + idx;
  }).filter((value, idx, arr) => value >= 1 && value <= totalPages && arr.indexOf(value) === idx);

  return (
    <div className="flex min-h-screen bg-[#F8FAF3] dark:bg-[#050813] dark:bg-[#0B1020] text-[#191C18] dark:text-[#EFF2EB]">
      <aside className="hidden h-screen w-72 shrink-0 flex-col gap-2 bg-[#F2F4ED] dark:bg-[#0B1227] dark:bg-[#11192B] py-8 md:flex">
        <div className="mb-10 flex items-center gap-3 px-8">
          <div className="flex h-10 w-10 items-center justify-center rounded-full bg-[#C8F542]">
            <Search className="h-4 w-4 text-[#4F6600]" />
          </div>
          <div>
            <h1 className="font-headline text-3xl font-bold leading-none">SureDeal</h1>
            <p className="mt-1 text-[10px] font-semibold uppercase tracking-[0.16em] text-[#747963] dark:text-[#8B97B5]">High-Confidence IAM</p>
          </div>
        </div>

        <nav className="flex-grow">
          <Link href="/dashboard/admin/users" className="mx-4 flex items-center gap-3 px-4 py-3 text-[#191C18] dark:text-[#EFF2EB]/70">
            Identity Hub
          </Link>
          <Link href="/dashboard/admin/invitations" className="mx-4 flex items-center gap-3 rounded-full bg-[#C8F542] px-4 py-3 font-bold text-[#191C18] dark:text-[#EFF2EB]">
            Access Control
          </Link>
          <Link href="/dashboard/admin/operations" className="mx-4 flex items-center gap-3 px-4 py-3 text-[#191C18] dark:text-[#EFF2EB]/70">
            System Health
          </Link>
        </nav>

        <div className="px-8 pb-2">
          <Link
            href="/dashboard/admin/users/invite"
            className="flex w-full items-center justify-center rounded-full bg-white dark:bg-[#111A42] dark:bg-[#121a2f] px-4 py-4 font-bold shadow-sm"
          >
            Invite Admin
          </Link>
        </div>
      </aside>

      <main className="min-w-0 flex-grow">
        <header className="sticky top-0 z-40 flex items-center justify-between bg-[#F8FAF3] dark:bg-[#050813] dark:bg-[#0B1020]/70 px-8 py-4 backdrop-blur-2xl">
          <div className="flex items-center gap-8">
            <form method="get" className="relative">
              {statusFilter !== "ALL" ? <input type="hidden" name="status" value={statusFilter} /> : null}
              {roleFilter !== "ALL" ? <input type="hidden" name="role" value={roleFilter} /> : null}
              {windowDays ? <input type="hidden" name="window" value={windowDays} /> : null}
              <Search className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-[#747963] dark:text-[#8B97B5]/60" />
              <input
                type="search"
                name="q"
                defaultValue={params.q || ""}
                placeholder="Search directory..."
                className="w-64 rounded-full border-none bg-[#F2F4ED] dark:bg-[#0B1227] dark:bg-[#11192B] py-2.5 pl-11 pr-6 text-sm"
              />
            </form>
            <nav className="hidden items-center gap-6 lg:flex">
              <Link href="/dashboard/admin/users" className="font-medium text-[#191C18] dark:text-[#EFF2EB]/60">
                Directory
              </Link>
              <span className="border-b-2 border-[#C8F542] pb-1 font-semibold">Roles</span>
              <Link href="/dashboard/admin/audit" className="font-medium text-[#191C18] dark:text-[#EFF2EB]/60">
                Audit Logs
              </Link>
            </nav>
          </div>
          <div className="flex items-center gap-4">
            <Bell className="h-5 w-5" />
            <Settings className="h-5 w-5" />
            <div className="h-10 w-10 rounded-full border-2 border-[#C8F542] bg-[#E7E9E2] dark:bg-[#171F3D]" />
          </div>
        </header>

        <div className="mx-auto w-full max-w-7xl px-8 py-10">
          <div className="mb-12 flex flex-col justify-between gap-6 md:flex-row md:items-end">
            <div className="max-w-2xl">
              <div className="mb-4 inline-flex items-center gap-2 rounded-full bg-[#73FCCF]/30 px-3 py-1 text-[#00513D]">
                <span className="h-1.5 w-1.5 rounded-full bg-[#006C52]" />
                <span className="font-headline text-xs font-bold uppercase tracking-[0.12em]">Real-time Lifecycle</span>
              </div>
              <h2 className="font-headline text-6xl font-extrabold tracking-tight">Invitation Queue</h2>
              <p className="mt-3 text-2xl text-[#444935] dark:text-[#9EA8CC] dark:text-[#AAB3C8]/80">
                Monitor and manage access invitations with real backend lifecycle state.
              </p>
            </div>
            <Link
              href="/dashboard/admin/users/invite"
              className="inline-flex items-center gap-2 rounded-full bg-[#191C18] px-6 py-3 font-bold text-white shadow-lg"
            >
              <Plus className="h-4 w-4" />
              New Invitation
            </Link>
          </div>

          <div className="mb-10 grid grid-cols-1 gap-6 md:grid-cols-4">
            <div className="rounded-3xl bg-[#F2F4ED] dark:bg-[#0B1227] dark:bg-[#11192B] p-6">
              <p className="text-xs font-bold uppercase tracking-[0.16em] text-[#747963] dark:text-[#8B97B5]">Active Links</p>
              <p className="mt-1 font-mono text-5xl font-bold">{activeLinks}</p>
            </div>
            <div className="rounded-3xl bg-[#F2F4ED] dark:bg-[#0B1227] dark:bg-[#11192B] p-6">
              <p className="text-xs font-bold uppercase tracking-[0.16em] text-[#747963] dark:text-[#8B97B5]">Pending</p>
              <p className="mt-1 font-mono text-5xl font-bold">{pending}</p>
            </div>
            <div className="rounded-3xl bg-[#F2F4ED] dark:bg-[#0B1227] dark:bg-[#11192B] p-6">
              <p className="text-xs font-bold uppercase tracking-[0.16em] text-[#747963] dark:text-[#8B97B5]">Revoked</p>
              <p className="mt-1 font-mono text-5xl font-bold">{revoked}</p>
            </div>
            <div className="rounded-3xl bg-[#F2F4ED] dark:bg-[#0B1227] dark:bg-[#11192B] p-6">
              <p className="text-xs font-bold uppercase tracking-[0.16em] text-[#747963] dark:text-[#8B97B5]">Acceptance Rate</p>
              <p className="mt-1 font-mono text-5xl font-bold text-[#007431]">{acceptanceRate}%</p>
            </div>
          </div>

          <div className="mb-6 flex flex-wrap items-center justify-between gap-6">
            <div className="flex flex-wrap items-center gap-2">
              <span className="mr-2 text-sm font-bold text-[#444935] dark:text-[#9EA8CC] dark:text-[#AAB3C8]">Status:</span>
              {(["ALL", "PENDING", "ACCEPTED", "EXPIRED", "REVOKED"] as const).map((value) => (
                <Link
                  key={value}
                  href={buildHref({
                    page: 1,
                    q: params.q,
                    role: roleFilter,
                    status: value,
                    windowDays,
                  })}
                  className={[
                    "rounded-full px-5 py-2 text-sm font-semibold transition-colors",
                    statusFilter === value
                      ? "bg-[#C8F542] font-bold text-[#566E00]"
                      : "bg-white dark:bg-[#111A42] dark:bg-[#121a2f] text-[#444935] dark:text-[#9EA8CC] dark:text-[#AAB3C8] hover:bg-[#E7E9E2] dark:bg-[#171F3D]",
                  ].join(" ")}
                >
                  {value === "ALL" ? "All Invitations" : value[0] + value.slice(1).toLowerCase()}
                </Link>
              ))}
            </div>
            <div className="flex items-center gap-3">
              {(["ALL", "TRUST_ADMIN", "OPS_ADMIN", "SUPER_ADMIN"] as const).map((value) => (
                <Link
                  key={value}
                  href={buildHref({
                    page: 1,
                    q: params.q,
                    status: statusFilter,
                    role: value,
                    windowDays,
                  })}
                  className={[
                    "rounded-full border px-4 py-2 text-sm font-semibold transition-colors",
                    roleFilter === value
                      ? "border-[#C8F542] bg-[#C8F542]/20 text-[#566E00]"
                      : "border-[#C4C9AF] dark:border-[#2A3550]/40 dark:border-[#2A3550] hover:bg-[#F2F4ED] dark:bg-[#0B1227] dark:bg-[#11192B]",
                  ].join(" ")}
                >
                  {value === "ALL" ? "Role: All" : invitationRoleLabel(value as UserRole)}
                </Link>
              ))}
              <Link
                href={buildHref({
                  page: 1,
                  q: params.q,
                  status: statusFilter,
                  role: roleFilter,
                  windowDays: windowDays ? null : 30,
                })}
                className={[
                  "inline-flex items-center gap-2 rounded-full border px-4 py-2 text-sm font-semibold",
                  windowDays
                    ? "border-[#C8F542] bg-[#C8F542]/20 text-[#566E00]"
                    : "border-[#C4C9AF] dark:border-[#2A3550]/40 dark:border-[#2A3550]",
                ].join(" ")}
              >
                <CalendarDays className="h-4 w-4" />
                {windowDays ? `Past ${windowDays} Days` : "Past 30 Days"}
              </Link>
            </div>
          </div>

          {rows.length === 0 ? (
            <EmptyStateCard
              variant="no-results"
              title="No invitations match this filter"
              description="Try another status, role filter, or search term."
              primaryAction={{ label: "Reset Filters", href: "/dashboard/admin/invitations" }}
              secondaryAction={{ label: "Create Invitation", href: "/dashboard/admin/users/invite" }}
            />
          ) : (
            <div className="overflow-hidden rounded-3xl bg-white dark:bg-[#111A42] dark:bg-[#121a2f] shadow-[0_40px_60px_rgba(25,28,24,0.04)]">
              <table className="w-full border-collapse">
                <thead>
                  <tr className="bg-[#F2F4ED] dark:bg-[#0B1227] dark:bg-[#11192B]/55">
                    <th className="px-6 py-5 text-left text-[11px] font-extrabold uppercase tracking-[0.15em] text-[#747963] dark:text-[#8B97B5]">Invitee Email</th>
                    <th className="px-6 py-5 text-left text-[11px] font-extrabold uppercase tracking-[0.15em] text-[#747963] dark:text-[#8B97B5]">Target Role</th>
                    <th className="px-6 py-5 text-left text-[11px] font-extrabold uppercase tracking-[0.15em] text-[#747963] dark:text-[#8B97B5]">Invited By</th>
                    <th className="px-6 py-5 text-left text-[11px] font-extrabold uppercase tracking-[0.15em] text-[#747963] dark:text-[#8B97B5]">Sent Date</th>
                    <th className="px-6 py-5 text-left text-[11px] font-extrabold uppercase tracking-[0.15em] text-[#747963] dark:text-[#8B97B5]">Expiry</th>
                    <th className="px-6 py-5 text-left text-[11px] font-extrabold uppercase tracking-[0.15em] text-[#747963] dark:text-[#8B97B5]">Status</th>
                    <th className="px-6 py-5 text-right text-[11px] font-extrabold uppercase tracking-[0.15em] text-[#747963] dark:text-[#8B97B5]">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#C4C9AF]/15">
                  {rows.map((row) => {
                    const invitedByName = row.invitedBy.name || row.invitedBy.email;
                    return (
                      <tr key={row.id} className="group transition-colors hover:bg-[#F2F4ED] dark:bg-[#0B1227] dark:bg-[#11192B]/30">
                        <td className="px-6 py-6">
                          <div className="flex flex-col">
                            <span className="text-xl font-bold">{row.inviteeEmail}</span>
                            <span className="text-xs text-[#747963] dark:text-[#8B97B5]">ID: {row.id}</span>
                          </div>
                        </td>
                        <td className="px-6 py-6">
                          <span className={["rounded-full px-3 py-1 text-xs font-bold uppercase tracking-[0.09em]", rolePill(row.targetRole)].join(" ")}>
                            {invitationRoleLabel(row.targetRole)}
                          </span>
                        </td>
                        <td className="px-6 py-6">
                          <div className="flex items-center gap-2">
                            <div className="flex h-6 w-6 items-center justify-center rounded-full bg-[#E7E9E2] dark:bg-[#171F3D] text-[10px] font-bold text-[#4F6600]">
                              {initials(invitedByName)}
                            </div>
                            <span className="text-sm font-medium">{invitedByName}</span>
                          </div>
                        </td>
                        <td className="px-6 py-6">
                          <span className="font-mono text-sm">{formatDate(row.lastSentAt)}</span>
                        </td>
                        <td className="px-6 py-6">
                          {row.expiresAt ? (
                            <div className="flex flex-col">
                              <span className="font-mono text-sm font-bold text-[#4F6600]">{relativeExpiry(row.expiresAt)}</span>
                              <span className="text-[10px] text-[#747963] dark:text-[#8B97B5]/60">{formatDateTime(row.expiresAt)}</span>
                            </div>
                          ) : (
                            <span className="font-mono text-sm text-[#747963] dark:text-[#8B97B5]/60">Never</span>
                          )}
                        </td>
                        <td className="px-6 py-6">
                          <span className={["inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-bold", statusPill(row.status)].join(" ")}>
                            <span className="h-1.5 w-1.5 rounded-full bg-current" />
                            {row.status[0] + row.status.slice(1).toLowerCase()}
                          </span>
                        </td>
                        <td className="px-6 py-6">
                          <InvitationActionsClient invitationId={row.id} status={row.status} />
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}

          <div className="mt-8 flex items-center justify-between">
            <span className="text-sm text-[#444935] dark:text-[#9EA8CC] dark:text-[#AAB3C8]">
              Showing <span className="font-bold text-[#191C18] dark:text-[#EFF2EB]">{start}-{end}</span> of {total} invitations
            </span>
            <div className="flex items-center gap-1">
              <Link
                href={buildHref({
                  page: Math.max(1, safePage - 1),
                  q: params.q,
                  status: statusFilter,
                  role: roleFilter,
                  windowDays,
                })}
                aria-disabled={safePage <= 1}
                className={["rounded-full p-2 transition-colors", safePage <= 1 ? "pointer-events-none opacity-30" : "hover:bg-[#F2F4ED] dark:bg-[#0B1227] dark:bg-[#11192B]"].join(" ")}
              >
                <ChevronLeft className="h-4 w-4" />
              </Link>
              {pageNumbers.map((value) => (
                <Link
                  key={value}
                  href={buildHref({
                    page: value,
                    q: params.q,
                    status: statusFilter,
                    role: roleFilter,
                    windowDays,
                  })}
                  className={[
                    "flex h-10 w-10 items-center justify-center rounded-full text-sm font-bold",
                    value === safePage ? "bg-[#C8F542] text-[#566E00]" : "hover:bg-[#F2F4ED] dark:bg-[#0B1227] dark:bg-[#11192B]",
                  ].join(" ")}
                >
                  {value}
                </Link>
              ))}
              <Link
                href={buildHref({
                  page: Math.min(totalPages, safePage + 1),
                  q: params.q,
                  status: statusFilter,
                  role: roleFilter,
                  windowDays,
                })}
                aria-disabled={safePage >= totalPages}
                className={["rounded-full p-2 transition-colors", safePage >= totalPages ? "pointer-events-none opacity-30" : "hover:bg-[#F2F4ED] dark:bg-[#0B1227] dark:bg-[#11192B]"].join(" ")}
              >
                <ChevronRight className="h-4 w-4" />
              </Link>
            </div>
          </div>
        </div>

        <Link
          href="/dashboard/admin/users/invite"
          className="fixed bottom-10 right-10 z-[100] flex h-16 w-16 items-center justify-center rounded-full bg-[#C8F542] text-[#566E00] shadow-[0_20px_40px_rgba(200,245,66,0.3)] transition-transform hover:scale-105"
          aria-label="Create new invitation"
        >
          <Plus className="h-7 w-7" />
        </Link>
      </main>
    </div>
  );
}


