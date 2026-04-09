import Link from "next/link";
import { redirect } from "next/navigation";
import { AccountState, AdminInvitationStatus, KycStatus, Prisma, UserRole } from "@prisma/client";
import { Bell, ChevronLeft, ChevronRight, Filter, Search, Settings, Shield, UserPlus } from "lucide-react";
import { EmptyStateCard } from "@/app/_components/empty-states";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { ADMIN_ROLES, hasAdminPermission, hasAdminRole } from "@/lib/rbac";
import { AdminUserRoleActions } from "./actions-client";

const PAGE_SIZE = 10;

type DirectoryTab = "ALL" | "ADMINS" | "SUSPENDED" | "INVITATIONS";
type StateFilter = "ALL" | "ACTIVE" | "SUSPENDED";
type RoleFilter = "ALL" | UserRole;
type KycFilter = "ALL" | KycStatus;

const ROLE_OPTIONS: UserRole[] = [
  UserRole.BUYER,
  UserRole.SELLER,
  UserRole.ADMIN,
  UserRole.SUPER_ADMIN,
  UserRole.TRUST_ADMIN,
  UserRole.OPS_ADMIN,
];

const ROLE_LABEL: Record<UserRole, string> = {
  BUYER: "Buyer",
  SELLER: "Seller",
  ADMIN: "Admin (Legacy)",
  SUPER_ADMIN: "Super Admin",
  TRUST_ADMIN: "Trust Admin",
  OPS_ADMIN: "Operations Admin",
};

const TAB_ITEMS: Array<{ key: DirectoryTab; label: string }> = [
  { key: "ALL", label: "All Users" },
  { key: "ADMINS", label: "Admin Accounts" },
  { key: "SUSPENDED", label: "Suspended" },
  { key: "INVITATIONS", label: "Invitations" },
];

function parseTab(value?: string): DirectoryTab {
  if (value === "ADMINS" || value === "SUSPENDED" || value === "INVITATIONS") return value;
  return "ALL";
}

function parseRole(value?: string): RoleFilter {
  if (!value || value === "ALL") return "ALL";
  return ROLE_OPTIONS.includes(value as UserRole) ? (value as UserRole) : "ALL";
}

function parseKyc(value?: string): KycFilter {
  if (value === "NONE" || value === "PENDING" || value === "VERIFIED" || value === "REJECTED") return value;
  return "ALL";
}

function parseState(value?: string): StateFilter {
  if (value === "ACTIVE" || value === "SUSPENDED") return value;
  return "ALL";
}

function roleLabel(role: UserRole) {
  return ROLE_LABEL[role] || role;
}

function formatDate(value: Date) {
  return new Intl.DateTimeFormat("en-GB", {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(value);
}

function formatDateTime(value: Date) {
  const date = new Intl.DateTimeFormat("en-GB", {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(value);
  const time = new Intl.DateTimeFormat("en-GB", {
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(value);
  return `${date} ${time}`;
}

function initials(name: string, email: string) {
  const source = name.trim() || email.trim();
  const parts = source.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) return `${parts[0][0] || ""}${parts[1][0] || ""}`.toUpperCase();
  return source.slice(0, 2).toUpperCase();
}

function buildUsersHref(params: {
  page?: number;
  q?: string;
  tab?: DirectoryTab;
  role?: RoleFilter;
  kyc?: KycFilter;
  state?: StateFilter;
  filters?: "0" | "1";
}) {
  const query = new URLSearchParams();
  if (params.page && params.page > 1) query.set("page", params.page.toString());
  if (params.q?.trim()) query.set("q", params.q.trim());
  if (params.tab && params.tab !== "ALL") query.set("tab", params.tab);
  if (params.role && params.role !== "ALL") query.set("role", params.role);
  if (params.kyc && params.kyc !== "ALL") query.set("kyc", params.kyc);
  if (params.state && params.state !== "ALL") query.set("state", params.state);
  if (params.filters === "1") query.set("filters", "1");
  const qs = query.toString();
  return qs ? `/dashboard/admin/users?${qs}` : "/dashboard/admin/users";
}

export default async function AdminUsersDirectoryPage({
  searchParams,
}: {
  searchParams: Promise<{
    page?: string;
    q?: string;
    tab?: string;
    role?: string;
    kyc?: string;
    state?: string;
    filters?: string;
  }>;
}) {
  const session = await auth();
  if (!session?.user?.id) redirect("/session-expired");
  if (!hasAdminRole(session.user.role)) redirect("/unauthorized");

  const canManageRoles = hasAdminPermission(session.user.role, "MANAGE_USER_ROLES");
  const canManageState = hasAdminPermission(session.user.role, "MANAGE_USER_STATE");
  const canManageInvitations = hasAdminPermission(
    session.user.role,
    "MANAGE_INVITATIONS"
  );
  const params = await searchParams;
  const tab = parseTab(params.tab);
  const roleFilter = parseRole(params.role);
  const kycFilter = parseKyc(params.kyc);
  const stateFilter = parseState(params.state);
  const filtersOpen = params.filters === "1" ? "1" : "0";
  const q = (params.q || "").trim().slice(0, 120);
  const pageRaw = Number.parseInt(params.page || "1", 10);
  const page = Number.isFinite(pageRaw) && pageRaw > 0 ? pageRaw : 1;

  if (tab === "INVITATIONS") {
    redirect("/dashboard/admin/invitations");
  }

  const whereParts: Prisma.UserWhereInput[] = [];
  if (q) {
    whereParts.push({
      OR: [
        { id: { contains: q, mode: "insensitive" } },
        { name: { contains: q, mode: "insensitive" } },
        { email: { contains: q, mode: "insensitive" } },
      ],
    });
  }
  if (roleFilter !== "ALL") whereParts.push({ role: roleFilter });
  if (kycFilter !== "ALL") whereParts.push({ kycStatus: kycFilter });
  if (stateFilter === "ACTIVE") whereParts.push({ accountState: AccountState.ACTIVE });
  if (stateFilter === "SUSPENDED") {
    whereParts.push({ accountState: { in: [AccountState.SUSPENDED, AccountState.BANNED] } });
  }
  if (tab === "ADMINS") whereParts.push({ role: { in: [...ADMIN_ROLES] } });
  if (tab === "SUSPENDED") {
    whereParts.push({ accountState: { in: [AccountState.SUSPENDED, AccountState.BANNED] } });
  }

  const where: Prisma.UserWhereInput = whereParts.length ? { AND: whereParts } : {};
  const skip = (page - 1) * PAGE_SIZE;

  const [totalUsers, adminUsers, suspendedUsers, pendingInvites] = await Promise.all([
    db.user.count(),
    db.user.count({ where: { role: { in: [...ADMIN_ROLES] } } }),
    db.user.count({
      where: { accountState: { in: [AccountState.SUSPENDED, AccountState.BANNED] } },
    }),
    db.adminInvitation.count({
      where: {
        status: AdminInvitationStatus.PENDING,
        OR: [{ expiresAt: null }, { expiresAt: { gt: new Date() } }],
      },
    }),
  ]);

  const [users, total] = await Promise.all([
    db.user.findMany({
      where,
      select: {
        id: true,
        name: true,
        email: true,
        role: true,
        kycStatus: true,
        accountState: true,
        createdAt: true,
        updatedAt: true,
        lastLoginAt: true,
      },
      orderBy: [{ lastLoginAt: "desc" }, { updatedAt: "desc" }],
      skip,
      take: PAGE_SIZE,
    }),
    db.user.count({ where }),
  ]);

  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const start = total === 0 ? 0 : (page - 1) * PAGE_SIZE + 1;
  const end = total === 0 ? 0 : Math.min(page * PAGE_SIZE, total);
  const pageNumbers = Array.from({ length: Math.min(totalPages, 3) }, (_, idx) => {
    const startPage = Math.max(1, Math.min(totalPages - 2, page - 1));
    return startPage + idx;
  }).filter((value, idx, arr) => value >= 1 && value <= totalPages && arr.indexOf(value) === idx);

  return (
    <div className="min-h-screen bg-[#F8FAF3] dark:bg-[#050813] dark:bg-[#0B1020] text-[#191C18] dark:text-[#EFF2EB]">
      <div className="flex h-screen overflow-hidden">
        <aside className="hidden h-full w-72 flex-col bg-[#F2F4ED] dark:bg-[#0B1227] dark:bg-[#11192B] py-8 md:flex">
          <div className="mb-10 px-8">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#C8F542] text-[#566E00]">
                <Shield className="h-5 w-5" />
              </div>
              <div>
                <h1 className="font-headline text-2xl font-bold leading-none">SureDeal</h1>
                <p className="mt-1 text-[10px] font-bold uppercase tracking-[0.2em] text-[#747963] dark:text-[#8B97B5]">Admin Console</p>
              </div>
            </div>
          </div>
          <nav className="flex-1 space-y-1 px-4">
            <Link href="/dashboard/admin/users" className="flex items-center gap-3 rounded-full bg-[#C8F542] px-4 py-3 text-sm font-bold">
              Identity Hub
            </Link>
            <Link href="/dashboard/admin/operations" className="flex items-center gap-3 px-4 py-3 text-sm text-[#191C18] dark:text-[#EFF2EB]/70">
              System Health
            </Link>
          </nav>
          <div className="mt-auto px-4">
            {canManageInvitations ? (
              <Link href="/dashboard/admin/users/invite" className="mb-6 flex w-full items-center justify-center rounded-full bg-[#4F6600] py-3 text-sm font-bold text-white">
                Invite Admin
              </Link>
            ) : null}
          </div>
        </aside>

        <main className="flex h-full flex-1 flex-col overflow-y-auto">
          <header className="sticky top-0 z-40 flex items-center justify-between bg-[#F8FAF3] dark:bg-[#050813] dark:bg-[#0B1020]/70 px-6 py-4 backdrop-blur-2xl md:px-8">
            <div className="hidden items-center gap-6 lg:flex">
              <span className="text-sm font-medium text-[#191C18] dark:text-[#EFF2EB]/70">Directory</span>
              <span className="text-sm font-medium text-[#191C18] dark:text-[#EFF2EB]/60">Roles</span>
              <span className="text-sm font-medium text-[#191C18] dark:text-[#EFF2EB]/60">Policies</span>
              <Link href="/dashboard/admin/audit" className="text-sm font-medium text-[#191C18] dark:text-[#EFF2EB]/60">
                Audit Logs
              </Link>
            </div>
            <div className="ml-auto flex items-center gap-4">
              <form method="get" className="relative hidden sm:block">
                {tab !== "ALL" ? <input type="hidden" name="tab" value={tab} /> : null}
                {roleFilter !== "ALL" ? <input type="hidden" name="role" value={roleFilter} /> : null}
                {kycFilter !== "ALL" ? <input type="hidden" name="kyc" value={kycFilter} /> : null}
                {stateFilter !== "ALL" ? <input type="hidden" name="state" value={stateFilter} /> : null}
                {filtersOpen === "1" ? <input type="hidden" name="filters" value="1" /> : null}
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#747963] dark:text-[#8B97B5]" />
                <input
                  type="search"
                  name="q"
                  defaultValue={q}
                  placeholder="Quick search catalog..."
                  className="w-64 rounded-full border-none bg-[#F2F4ED] dark:bg-[#0B1227] dark:bg-[#11192B] py-2 pl-10 pr-4 text-xs"
                />
              </form>
              <Bell className="h-5 w-5" />
              <Settings className="h-5 w-5" />
              <div className="h-10 w-10 rounded-full border-2 border-[#C8F542] bg-[#E7E9E2] dark:bg-[#171F3D]" />
            </div>
          </header>

          <div className="mx-auto w-full max-w-7xl p-6 md:p-8">
            <section className="mb-10">
              <h2 className="font-headline text-5xl font-extrabold tracking-tight">User Directory</h2>
              <p className="mt-2 max-w-2xl text-[#444935] dark:text-[#9EA8CC] dark:text-[#AAB3C8]">
                Manage high-confidence access across the entire SureDeal ecosystem.
              </p>
            </section>

            <section className="mb-10 grid grid-cols-1 gap-6 md:grid-cols-2 xl:grid-cols-4">
              <div className="rounded-3xl bg-white dark:bg-[#111A42] dark:bg-[#121a2f] p-6 shadow-[0_40px_60px_rgba(25,28,24,0.04)]">
                <p className="text-xs font-bold uppercase tracking-[0.2em] text-[#444935] dark:text-[#9EA8CC] dark:text-[#AAB3C8]">Total Users</p>
                <p className="mt-2 font-ledger text-5xl font-bold tracking-tight">{totalUsers.toLocaleString("en-US")}</p>
              </div>
              <div className="rounded-3xl bg-white dark:bg-[#111A42] dark:bg-[#121a2f] p-6 shadow-[0_40px_60px_rgba(25,28,24,0.04)]">
                <p className="text-xs font-bold uppercase tracking-[0.2em] text-[#444935] dark:text-[#9EA8CC] dark:text-[#AAB3C8]">Admin Users</p>
                <p className="mt-2 font-ledger text-5xl font-bold tracking-tight">{adminUsers.toLocaleString("en-US")}</p>
              </div>
              <div className="rounded-3xl bg-white dark:bg-[#111A42] dark:bg-[#121a2f] p-6 shadow-[0_40px_60px_rgba(25,28,24,0.04)]">
                <p className="text-xs font-bold uppercase tracking-[0.2em] text-[#444935] dark:text-[#9EA8CC] dark:text-[#AAB3C8]">Pending Invites</p>
                <p className="mt-2 font-ledger text-5xl font-bold tracking-tight">{pendingInvites.toLocaleString("en-US")}</p>
              </div>
              <div className="rounded-3xl bg-white dark:bg-[#111A42] dark:bg-[#121a2f] p-6 shadow-[0_40px_60px_rgba(25,28,24,0.04)]">
                <p className="text-xs font-bold uppercase tracking-[0.2em] text-[#444935] dark:text-[#9EA8CC] dark:text-[#AAB3C8]">Suspended</p>
                <p className="mt-2 font-ledger text-5xl font-bold tracking-tight">{suspendedUsers.toLocaleString("en-US")}</p>
              </div>
            </section>

            <section className="mb-6 flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
              <div className="flex flex-wrap gap-2 rounded-full bg-[#F2F4ED] dark:bg-[#0B1227] dark:bg-[#11192B] p-1">
                {TAB_ITEMS.map((item) => {
                  const active = tab === item.key;
                  const href =
                    item.key === "INVITATIONS"
                      ? "/dashboard/admin/invitations"
                      : buildUsersHref({
                          page: 1,
                          q,
                          tab: item.key,
                          role: roleFilter,
                          kyc: kycFilter,
                          state: stateFilter,
                          filters: filtersOpen,
                        });
                  return (
                    <Link
                      key={item.key}
                      href={href}
                      className={[
                        "rounded-full px-6 py-2 text-sm font-medium transition-colors",
                        active ? "bg-white dark:bg-[#111A42] dark:bg-[#121a2f] font-bold shadow-sm" : "text-[#444935] dark:text-[#9EA8CC] dark:text-[#AAB3C8] hover:text-[#191C18] dark:text-[#EFF2EB]",
                      ].join(" ")}
                    >
                      {item.label}
                    </Link>
                  );
                })}
              </div>

              <div className="flex items-center gap-3">
                <Link
                  href={buildUsersHref({
                    page: 1,
                    q,
                    tab,
                    role: roleFilter,
                    kyc: kycFilter,
                    state: stateFilter,
                    filters: filtersOpen === "1" ? "0" : "1",
                  })}
                  className="inline-flex items-center gap-2 rounded-full border-2 border-[#C4C9AF] dark:border-[#2A3550]/40 dark:border-[#2A3550] px-5 py-2.5 text-sm font-bold"
                >
                  <Filter className="h-4 w-4" />
                  Filters
                </Link>
                {canManageInvitations ? (
                  <Link href="/dashboard/admin/users/invite" className="inline-flex items-center gap-2 rounded-full bg-[#C8F542] px-6 py-2.5 text-sm font-bold text-[#566E00]">
                    <UserPlus className="h-4 w-4" />
                    Add User
                  </Link>
                ) : null}
              </div>
            </section>

            {filtersOpen === "1" ? (
              <section className="mb-6 rounded-3xl border border-[#C4C9AF] dark:border-[#2A3550]/30 dark:border-[#2A3550] bg-white dark:bg-[#111A42] dark:bg-[#121a2f] p-5">
                <form method="get" className="grid grid-cols-1 gap-3 md:grid-cols-6">
                  <input type="hidden" name="tab" value={tab} />
                  <input type="hidden" name="filters" value="1" />
                  <input type="text" name="q" defaultValue={q} placeholder="Search users" className="rounded-xl border border-[#C4C9AF] dark:border-[#2A3550]/30 dark:border-[#2A3550] bg-[#F8FAF3] dark:bg-[#050813] dark:bg-[#0B1020] px-3 py-2 text-sm md:col-span-2" />
                  <select name="role" defaultValue={roleFilter} className="rounded-xl border border-[#C4C9AF] dark:border-[#2A3550]/30 dark:border-[#2A3550] bg-[#F8FAF3] dark:bg-[#050813] dark:bg-[#0B1020] px-3 py-2 text-sm">
                    <option value="ALL">All Roles</option>
                    {ROLE_OPTIONS.map((role) => (
                      <option key={role} value={role}>
                        {roleLabel(role)}
                      </option>
                    ))}
                  </select>
                  <select name="kyc" defaultValue={kycFilter} className="rounded-xl border border-[#C4C9AF] dark:border-[#2A3550]/30 dark:border-[#2A3550] bg-[#F8FAF3] dark:bg-[#050813] dark:bg-[#0B1020] px-3 py-2 text-sm">
                    <option value="ALL">All KYC</option>
                    <option value="NONE">Not Started</option>
                    <option value="PENDING">Pending</option>
                    <option value="VERIFIED">Verified</option>
                    <option value="REJECTED">Rejected</option>
                  </select>
                  <select name="state" defaultValue={stateFilter} className="rounded-xl border border-[#C4C9AF] dark:border-[#2A3550]/30 dark:border-[#2A3550] bg-[#F8FAF3] dark:bg-[#050813] dark:bg-[#0B1020] px-3 py-2 text-sm">
                    <option value="ALL">All States</option>
                    <option value="ACTIVE">Active</option>
                    <option value="SUSPENDED">Suspended</option>
                  </select>
                  <div className="flex items-center gap-2 md:justify-end">
                    <button type="submit" className="rounded-full bg-[#C8F542] px-4 py-2 text-xs font-bold text-[#566E00]">
                      Apply
                    </button>
                    <Link href={buildUsersHref({ page: 1, tab, filters: "1" })} className="rounded-full bg-[#F2F4ED] dark:bg-[#0B1227] dark:bg-[#11192B] px-4 py-2 text-xs font-bold">
                      Reset
                    </Link>
                  </div>
                </form>
              </section>
            ) : null}

            {users.length === 0 ? (
              <EmptyStateCard
                variant={q || roleFilter !== "ALL" || kycFilter !== "ALL" || stateFilter !== "ALL" ? "no-results" : "no-records"}
                title={q || roleFilter !== "ALL" || kycFilter !== "ALL" || stateFilter !== "ALL" ? "No matching users found" : "No users available"}
                description="Try changing your filters or search terms."
                primaryAction={{ label: "Clear Filters", href: "/dashboard/admin/users" }}
              />
            ) : (
              <section className="overflow-hidden rounded-3xl bg-white dark:bg-[#111A42] dark:bg-[#121a2f] shadow-[0_40px_60px_rgba(25,28,24,0.04)]">
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[980px] border-collapse text-left">
                    <thead>
                      <tr className="bg-[#F2F4ED] dark:bg-[#0B1227] dark:bg-[#11192B]/70">
                        <th className="px-8 py-5 text-[10px] font-extrabold uppercase tracking-[0.2em] text-[#444935] dark:text-[#9EA8CC] dark:text-[#AAB3C8]">Name & Identity</th>
                        <th className="px-6 py-5 text-[10px] font-extrabold uppercase tracking-[0.2em] text-[#444935] dark:text-[#9EA8CC] dark:text-[#AAB3C8]">Role</th>
                        <th className="px-6 py-5 text-center text-[10px] font-extrabold uppercase tracking-[0.2em] text-[#444935] dark:text-[#9EA8CC] dark:text-[#AAB3C8]">KYC Status</th>
                        <th className="px-6 py-5 text-[10px] font-extrabold uppercase tracking-[0.2em] text-[#444935] dark:text-[#9EA8CC] dark:text-[#AAB3C8]">Last Active</th>
                        <th className="px-6 py-5 text-[10px] font-extrabold uppercase tracking-[0.2em] text-[#444935] dark:text-[#9EA8CC] dark:text-[#AAB3C8]">State</th>
                        <th className="px-6 py-5 text-[10px] font-extrabold uppercase tracking-[0.2em] text-[#444935] dark:text-[#9EA8CC] dark:text-[#AAB3C8]">Created Date</th>
                        <th className="px-8 py-5 text-right text-[10px] font-extrabold uppercase tracking-[0.2em] text-[#444935] dark:text-[#9EA8CC] dark:text-[#AAB3C8]">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#E7E9E2]">
                      {users.map((user) => {
                        const isSuspended = user.accountState !== AccountState.ACTIVE;
                        const stateLabel =
                          user.accountState === AccountState.BANNED
                            ? "Banned"
                            : user.accountState === AccountState.SUSPENDED
                              ? "Suspended"
                              : "Active";
                        const stateColor = isSuspended ? "bg-[#BA1A1A]" : "bg-[#006E2D]";
                        return (
                          <tr key={user.id} className="group transition-colors hover:bg-[#F2F4ED] dark:bg-[#0B1227] dark:bg-[#11192B]/40">
                            <td className="px-8 py-6">
                              <div className="flex items-center gap-4">
                                <div className="flex h-10 w-10 items-center justify-center rounded-full bg-[#E7E9E2] dark:bg-[#171F3D] font-headline text-sm font-bold text-[#4F6600]">
                                  {initials(user.name || "", user.email)}
                                </div>
                                <div>
                                  <p className="font-headline text-xl font-bold leading-tight">{user.name || "Unnamed User"}</p>
                                  <p className="font-ledger text-xs text-[#444935] dark:text-[#9EA8CC] dark:text-[#AAB3C8]">{user.email}</p>
                                </div>
                              </div>
                            </td>
                            <td className="px-6 py-6">
                              <span className="inline-flex rounded-full bg-[#F2F4ED] dark:bg-[#0B1227] dark:bg-[#11192B] px-3 py-1 text-[11px] font-bold text-[#444935] dark:text-[#9EA8CC] dark:text-[#AAB3C8]">
                                {roleLabel(user.role)}
                              </span>
                            </td>
                            <td className="px-6 py-6 text-center">
                              <span className="inline-flex rounded-full bg-[#F2F4ED] dark:bg-[#0B1227] dark:bg-[#11192B] px-3 py-1 text-[11px] font-bold text-[#444935] dark:text-[#9EA8CC] dark:text-[#AAB3C8]">
                                {user.kycStatus}
                              </span>
                            </td>
                            <td className="px-6 py-6 font-ledger text-sm text-[#191C18] dark:text-[#EFF2EB]/80">
                              {user.lastLoginAt ? formatDateTime(user.lastLoginAt) : "Never signed in"}
                            </td>
                            <td className="px-6 py-6">
                              <div className="flex items-center gap-2">
                                <span className={["h-2 w-2 rounded-full", stateColor].join(" ")} />
                                <span className="text-xs font-bold">{stateLabel}</span>
                              </div>
                            </td>
                            <td className="px-6 py-6 font-ledger text-sm text-[#191C18] dark:text-[#EFF2EB]/70">{formatDate(user.createdAt)}</td>
                            <td className="px-8 py-6 text-right">
                              <AdminUserRoleActions
                                actorUserId={session.user.id}
                                userId={user.id}
                                userName={user.name || user.email}
                                currentRole={user.role}
                                currentAccountState={user.accountState}
                                canManageRoles={canManageRoles}
                                canManageState={canManageState}
                              />
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
                <div className="flex items-center justify-between border-t border-[#E7E9E2] bg-[#F2F4ED] dark:bg-[#0B1227] dark:bg-[#11192B]/20 px-8 py-6">
                  <p className="text-xs text-[#444935] dark:text-[#9EA8CC] dark:text-[#AAB3C8]">
                    Showing <span className="font-ledger font-bold text-[#191C18] dark:text-[#EFF2EB]">{start}-{end}</span> of{" "}
                    <span className="font-ledger font-bold text-[#191C18] dark:text-[#EFF2EB]">{total.toLocaleString("en-US")}</span> results
                  </p>
                  <div className="flex items-center gap-3">
                    <Link
                      href={buildUsersHref({ page: Math.max(1, page - 1), q, tab, role: roleFilter, kyc: kycFilter, state: stateFilter, filters: filtersOpen })}
                      aria-disabled={page <= 1}
                      className={["rounded-full p-2 transition-colors", page <= 1 ? "pointer-events-none opacity-30" : "hover:bg-[#E7E9E2] dark:bg-[#171F3D]"].join(" ")}
                    >
                      <ChevronLeft className="h-4 w-4" />
                    </Link>
                    <div className="flex items-center gap-2">
                      {pageNumbers.map((value) => (
                        <Link
                          key={value}
                          href={buildUsersHref({ page: value, q, tab, role: roleFilter, kyc: kycFilter, state: stateFilter, filters: filtersOpen })}
                          className={[
                            "flex h-8 w-8 items-center justify-center rounded-full text-xs font-bold",
                            value === page ? "bg-[#C8F542] text-[#566E00]" : "text-[#191C18] dark:text-[#EFF2EB] hover:bg-[#E7E9E2] dark:bg-[#171F3D]",
                          ].join(" ")}
                        >
                          {value}
                        </Link>
                      ))}
                    </div>
                    <Link
                      href={buildUsersHref({ page: Math.min(totalPages, page + 1), q, tab, role: roleFilter, kyc: kycFilter, state: stateFilter, filters: filtersOpen })}
                      aria-disabled={page >= totalPages}
                      className={["rounded-full p-2 transition-colors", page >= totalPages ? "pointer-events-none opacity-30" : "hover:bg-[#E7E9E2] dark:bg-[#171F3D]"].join(" ")}
                    >
                      <ChevronRight className="h-4 w-4" />
                    </Link>
                  </div>
                </div>
              </section>
            )}
          </div>
        </main>
      </div>
    </div>
  );
}


