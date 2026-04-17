import Link from "next/link";
import { UserRole } from "@prisma/client";
import {
  ClipboardList,
  Gavel,
  LayoutDashboard,
  Search,
  Settings2,
  ShieldCheck,
  UserCog,
  UserPlus,
  Users,
  Wallet,
} from "lucide-react";
import {
  getAdminDutyScope,
  getAdminRoleChip,
  getRoleScopedAdminNav,
  getRoleScopedModuleNames,
} from "@/lib/admin-dashboard";

type DashboardTab = {
  label: string;
  href?: string;
  active?: boolean;
};

interface RoleScopedAdminShellProps {
  role: UserRole | undefined;
  title: string;
  subtitle: string;
  activeHref: string;
  tabs?: DashboardTab[];
  topActions?: React.ReactNode;
  children: React.ReactNode;
}

function isNavItemActive(activeHref: string, href: string) {
  return activeHref === href || activeHref.startsWith(`${href}/`);
}

function navIcon(href: string) {
  if (href.includes("/trust")) return <Gavel className="h-4 w-4" />;
  if (href.includes("/disputes")) return <Gavel className="h-4 w-4" />;
  if (href.includes("/risk/reviews")) return <ShieldCheck className="h-4 w-4" />;
  if (href.includes("/kyc")) return <ShieldCheck className="h-4 w-4" />;
  if (href.includes("/finance")) return <Wallet className="h-4 w-4" />;
  if (href.includes("/reconciliation")) return <Wallet className="h-4 w-4" />;
  if (href.includes("/incidents")) return <Settings2 className="h-4 w-4" />;
  if (href.includes("/operations")) return <Settings2 className="h-4 w-4" />;
  if (href.includes("/compliance")) return <ClipboardList className="h-4 w-4" />;
  if (href.includes("/audit")) return <ClipboardList className="h-4 w-4" />;
  if (href.includes("/users/invite")) return <UserPlus className="h-4 w-4" />;
  if (href.includes("/users")) return <Users className="h-4 w-4" />;
  if (href.includes("/invitations")) return <UserCog className="h-4 w-4" />;
  if (href.includes("/dashboard/admin")) return <LayoutDashboard className="h-4 w-4" />;
  return <LayoutDashboard className="h-4 w-4" />;
}

export function RoleScopedAdminShell({
  role,
  title,
  subtitle,
  activeHref,
  tabs = [],
  topActions,
  children,
}: RoleScopedAdminShellProps) {
  const navGroups = getRoleScopedAdminNav(role);
  const moduleNames = getRoleScopedModuleNames(role);
  const roleChip = getAdminRoleChip(role);
  const dutyScope = getAdminDutyScope(role);

  return (
    <div className="min-h-screen bg-[#F8FAF3] text-[#191C18] dark:bg-[#050813] dark:text-[#EFF2EB]">
      <div className="mx-auto flex min-h-screen w-full max-w-screen-2xl">
        <aside className="hidden w-72 shrink-0 border-r border-[#C4C9AF]/30 bg-[#F2F4ED] px-5 py-6 dark:border-[#2A3550]/20 dark:bg-[#0B1227] lg:flex lg:flex-col">
          <Link href="/dashboard/admin" className="px-3 py-4">
            <p className="font-headline text-2xl font-black tracking-tight">SureDeal Admin</p>
            <p className="mt-1 text-[10px] font-bold uppercase tracking-[0.18em] text-[#747963] dark:text-[#8B97B5]">
              Role Scoped Console
            </p>
          </Link>

          <div className="mt-6 space-y-4 overflow-y-auto pr-1">
            {navGroups.map((group) => (
              <div key={group.group}>
                <p className="px-3 text-[10px] font-bold uppercase tracking-[0.18em] text-[#747963] dark:text-[#8B97B5]">
                  {group.group}
                </p>
                <div className="mt-2 space-y-1">
                  {group.items.map((item) => {
                    const active = isNavItemActive(activeHref, item.href);
                    return (
                      <Link
                        key={item.href}
                        href={item.href}
                        className={`flex items-center gap-3 rounded-2xl px-3 py-2.5 text-sm font-semibold transition-all ${
                          active
                            ? "bg-[#C8F542] text-[#566E00]"
                            : "text-[#191C18]/75 hover:bg-white dark:text-[#EFF2EB]/70 dark:hover:bg-[#111A42]"
                        }`}
                      >
                        {navIcon(item.href)}
                        <span>{item.label}</span>
                      </Link>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>

          <div className="mt-auto rounded-2xl border border-[#C4C9AF]/30 bg-white/70 p-4 dark:border-[#2A3550]/20 dark:bg-[#111A42]/60">
            <p className="text-[10px] font-bold uppercase tracking-[0.18em] text-[#747963] dark:text-[#8B97B5]">
              Current Scope
            </p>
            <p className="mt-2 text-sm font-bold">{roleChip}</p>
            <p className="mt-1 text-xs text-[#444935] dark:text-[#9EA8CC]">{dutyScope}</p>
          </div>
        </aside>

        <div className="flex min-h-screen min-w-0 flex-1 flex-col">
          <header className="sticky top-0 z-40 border-b border-[#C4C9AF]/30 bg-[#F8FAF3]/85 px-6 py-4 backdrop-blur-xl dark:border-[#2A3550]/20 dark:bg-[#050813]/80 md:px-8">
            <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="inline-flex rounded-full bg-[#85FB9A]/45 px-3 py-1 text-[10px] font-bold uppercase tracking-[0.18em] text-[#005320]">
                    {roleChip}
                  </span>
                  <span className="text-[11px] font-semibold text-[#747963] dark:text-[#8B97B5]">
                    {dutyScope}
                  </span>
                </div>
                <h1 className="mt-3 font-headline text-3xl font-black tracking-tight md:text-4xl">{title}</h1>
                <p className="mt-2 max-w-3xl text-sm text-[#444935] dark:text-[#9EA8CC] md:text-base">
                  {subtitle}
                </p>
              </div>

              <div className="flex flex-col items-stretch gap-3 sm:flex-row sm:items-center">
                <form method="get" action="/dashboard/admin" className="relative">
                  <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#747963] dark:text-[#8B97B5]" />
                  <input
                    list="role-scoped-admin-modules"
                    type="search"
                    name="q"
                    placeholder="Search permitted modules..."
                    className="w-full rounded-full border-none bg-white py-2.5 pl-10 pr-4 text-sm text-[#191C18] shadow-sm focus:ring-2 focus:ring-[#C8F542] dark:bg-[#111A42] dark:text-[#EFF2EB] sm:w-72"
                  />
                  <datalist id="role-scoped-admin-modules">
                    {moduleNames.map((name) => (
                      <option key={name} value={name} />
                    ))}
                  </datalist>
                </form>
                {topActions}
              </div>
            </div>

            {tabs.length > 0 ? (
              <div className="mt-4 flex flex-wrap items-center gap-2">
                {tabs.map((tab) =>
                  tab.href ? (
                    <Link
                      key={tab.label}
                      href={tab.href}
                      className={`rounded-full px-4 py-2 text-xs font-bold uppercase tracking-[0.12em] ${
                        tab.active
                          ? "bg-[#C8F542] text-[#566E00]"
                          : "bg-white text-[#444935] hover:bg-[#E7E9E2] dark:bg-[#111A42] dark:text-[#9EA8CC] dark:hover:bg-[#171F3D]"
                      }`}
                    >
                      {tab.label}
                    </Link>
                  ) : (
                    <span
                      key={tab.label}
                      className={`rounded-full px-4 py-2 text-xs font-bold uppercase tracking-[0.12em] ${
                        tab.active
                          ? "bg-[#C8F542] text-[#566E00]"
                          : "bg-white text-[#444935] dark:bg-[#111A42] dark:text-[#9EA8CC]"
                      }`}
                    >
                      {tab.label}
                    </span>
                  )
                )}
              </div>
            ) : null}
          </header>

          <main className="flex-1 px-6 py-8 md:px-8">{children}</main>
        </div>
      </div>
    </div>
  );
}
