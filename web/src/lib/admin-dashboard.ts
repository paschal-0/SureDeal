import { UserRole } from "@prisma/client";
import { AdminPermission, hasAdminPermission, hasAdminRole } from "@/lib/rbac";

export type AdminDashboardVariant = "trust" | "ops" | "super";

export interface AdminNavItem {
  group: string;
  label: string;
  href: string;
  permission?: AdminPermission;
}

const ROLE_DASHBOARD_MAP: Record<UserRole, AdminDashboardVariant | null> = {
  [UserRole.BUYER]: null,
  [UserRole.SELLER]: null,
  [UserRole.TRUST_ADMIN]: "trust",
  [UserRole.OPS_ADMIN]: "ops",
  [UserRole.SUPER_ADMIN]: "super",
  [UserRole.ADMIN]: "super",
};

const BASE_NAV_ITEMS: readonly AdminNavItem[] = [
  {
    group: "Trust",
    label: "Dispute Queue",
    href: "/dashboard/admin/trust",
    permission: "DISPUTE_MANAGE",
  },
  {
    group: "Trust",
    label: "Assignment Board",
    href: "/dashboard/admin/trust/assignment",
    permission: "DISPUTE_MANAGE",
  },
  {
    group: "Trust",
    label: "High-Risk Queue",
    href: "/dashboard/admin/trust/high-risk",
    permission: "DISPUTE_MANAGE",
  },
  {
    group: "Trust",
    label: "SLA & Quality",
    href: "/dashboard/admin/trust/quality",
    permission: "DISPUTE_MANAGE",
  },
  {
    group: "Trust",
    label: "KYC Queue",
    href: "/dashboard/admin/kyc",
    permission: "KYC_MANAGE",
  },
  {
    group: "Trust",
    label: "Risk Review Inbox",
    href: "/dashboard/admin/risk/reviews",
    permission: "DISPUTE_MANAGE",
  },
  {
    group: "Ops",
    label: "Finance Exceptions",
    href: "/dashboard/admin/finance",
    permission: "FINANCE_MANAGE",
  },
  {
    group: "Ops",
    label: "Reconciliation Console",
    href: "/dashboard/admin/reconciliation",
    permission: "FINANCE_MANAGE",
  },
  {
    group: "Ops",
    label: "Operations Runs",
    href: "/dashboard/admin/operations",
    permission: "OPERATIONS_RUN",
  },
  {
    group: "Ops",
    label: "Operations Metrics",
    href: "/dashboard/admin/operations/metrics",
    permission: "OPERATIONS_RUN",
  },
  {
    group: "Ops",
    label: "Audit Logs",
    href: "/dashboard/admin/audit",
    permission: "AUDIT_READ",
  },
  {
    group: "Ops",
    label: "Compliance Report",
    href: "/dashboard/admin/compliance/report",
    permission: "AUDIT_READ",
  },
  {
    group: "Ops",
    label: "Incident Console",
    href: "/dashboard/admin/incidents",
    permission: "OPERATIONS_RUN",
  },
  {
    group: "Ops",
    label: "User State",
    href: "/dashboard/admin/users",
    permission: "MANAGE_USER_STATE",
  },
  {
    group: "Governance",
    label: "User Directory",
    href: "/dashboard/admin/users",
    permission: "MANAGE_USER_ROLES",
  },
  {
    group: "Governance",
    label: "Invite Admin",
    href: "/dashboard/admin/super",
    permission: "MANAGE_INVITATIONS",
  },
  {
    group: "Governance",
    label: "Invitation Queue",
    href: "/dashboard/admin/super",
    permission: "MANAGE_INVITATIONS",
  },
  {
    group: "Global Read",
    label: "Escrows",
    href: "/dashboard/escrows",
    permission: "ESCROW_GLOBAL_READ",
  },
  {
    group: "Global Read",
    label: "Transactions",
    href: "/dashboard/transactions",
    permission: "TRANSACTION_GLOBAL_READ",
  },
];

export function getAdminDashboardVariant(role: unknown): AdminDashboardVariant | null {
  if (typeof role !== "string") return null;
  const normalized = role as UserRole;
  return ROLE_DASHBOARD_MAP[normalized] ?? null;
}

export function getAdminDashboardPath(role: unknown): string | null {
  const variant = getAdminDashboardVariant(role);
  if (!variant) return null;
  return `/dashboard/admin/${variant}`;
}

export function getAdminRoleChip(role: unknown): string {
  if (role === UserRole.TRUST_ADMIN) return "Trust Admin";
  if (role === UserRole.OPS_ADMIN) return "Ops Admin";
  if (role === UserRole.SUPER_ADMIN) return "Super Admin";
  if (role === UserRole.ADMIN) return "Legacy Full Access";
  return "Restricted User";
}

export function getAdminDutyScope(role: unknown): string {
  if (role === UserRole.TRUST_ADMIN) {
    return "Trust Operations: disputes, KYC, and risk oversight";
  }
  if (role === UserRole.OPS_ADMIN) {
    return "Platform Operations: finance exceptions, system jobs, and user state";
  }
  if (role === UserRole.SUPER_ADMIN || role === UserRole.ADMIN) {
    return "Governance + Trust + Ops + Audit";
  }
  return "No admin scope";
}

export function getRoleScopedAdminNav(role: unknown): Array<{ group: string; items: AdminNavItem[] }> {
  if (!hasAdminRole(role)) return [];

  const dashboardPath = getAdminDashboardPath(role) ?? "/dashboard/admin";
  const dashboardItem: AdminNavItem = {
    group: "Dashboard",
    label: "Command Dashboard",
    href: dashboardPath,
  };

  const allowed = BASE_NAV_ITEMS.filter((item) =>
    item.permission ? hasAdminPermission(role, item.permission) : true
  );

  const grouped = new Map<string, AdminNavItem[]>();
  grouped.set("Dashboard", [dashboardItem]);

  for (const item of allowed) {
    const existing = grouped.get(item.group) ?? [];
    if (!existing.some((existingItem) => existingItem.href === item.href)) {
      existing.push(item);
      grouped.set(item.group, existing);
    }
  }

  return [...grouped.entries()].map(([group, items]) => ({ group, items }));
}

export function getRoleScopedModuleNames(role: unknown): string[] {
  return getRoleScopedAdminNav(role).flatMap((group) => group.items.map((item) => item.label));
}
