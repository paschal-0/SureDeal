import { UserRole } from "@prisma/client";

export type AdminPermission =
  | "ESCROW_GLOBAL_READ"
  | "TRANSACTION_GLOBAL_READ"
  | "DISPUTE_MANAGE"
  | "KYC_MANAGE"
  | "FINANCE_MANAGE"
  | "OPERATIONS_RUN"
  | "AUDIT_READ"
  | "ESCROW_FORCE_ACTIONS"
  | "MANAGE_USER_ROLES"
  | "MANAGE_USER_STATE"
  | "MANAGE_INVITATIONS";

const ALL_ADMIN_PERMISSIONS: readonly AdminPermission[] = [
  "ESCROW_GLOBAL_READ",
  "TRANSACTION_GLOBAL_READ",
  "DISPUTE_MANAGE",
  "KYC_MANAGE",
  "FINANCE_MANAGE",
  "OPERATIONS_RUN",
  "AUDIT_READ",
  "ESCROW_FORCE_ACTIONS",
  "MANAGE_USER_ROLES",
  "MANAGE_USER_STATE",
  "MANAGE_INVITATIONS",
];

export const ADMIN_ROLES: readonly UserRole[] = [
  UserRole.ADMIN,
  UserRole.SUPER_ADMIN,
  UserRole.TRUST_ADMIN,
  UserRole.OPS_ADMIN,
];

export const NON_ADMIN_ROLES: readonly UserRole[] = [UserRole.BUYER, UserRole.SELLER];

export const ASSIGNABLE_USER_ROLES: readonly UserRole[] = [
  UserRole.BUYER,
  UserRole.SELLER,
  UserRole.TRUST_ADMIN,
  UserRole.OPS_ADMIN,
  UserRole.SUPER_ADMIN,
  UserRole.ADMIN,
];

const ROLE_PERMISSION_MAP: Record<UserRole, readonly AdminPermission[]> = {
  [UserRole.BUYER]: [],
  [UserRole.SELLER]: [],
  [UserRole.TRUST_ADMIN]: [
    "ESCROW_GLOBAL_READ",
    "TRANSACTION_GLOBAL_READ",
    "DISPUTE_MANAGE",
    "KYC_MANAGE",
  ],
  [UserRole.OPS_ADMIN]: [
    "ESCROW_GLOBAL_READ",
    "TRANSACTION_GLOBAL_READ",
    "FINANCE_MANAGE",
    "OPERATIONS_RUN",
    "AUDIT_READ",
    "ESCROW_FORCE_ACTIONS",
    "MANAGE_USER_STATE",
  ],
  [UserRole.SUPER_ADMIN]: ALL_ADMIN_PERMISSIONS,
  [UserRole.ADMIN]: ALL_ADMIN_PERMISSIONS,
};

const ADMIN_ROLE_SET = new Set<UserRole>(ADMIN_ROLES);
const USER_ROLE_SET = new Set<UserRole>(Object.values(UserRole));

function normalizeRole(role: unknown): UserRole | undefined {
  if (typeof role !== "string") return undefined;
  return USER_ROLE_SET.has(role as UserRole) ? (role as UserRole) : undefined;
}

export function hasRole(role: unknown, allowedRoles: readonly UserRole[]) {
  const normalized = normalizeRole(role);
  return normalized ? allowedRoles.includes(normalized) : false;
}

export function hasAdminRole(role: unknown) {
  const normalized = normalizeRole(role);
  return normalized ? ADMIN_ROLE_SET.has(normalized) : false;
}

export function hasAdminPermission(role: unknown, permission: AdminPermission) {
  const normalized = normalizeRole(role);
  if (!normalized) return false;
  return ROLE_PERMISSION_MAP[normalized].includes(permission);
}

export function hasAnyAdminPermission(
  role: unknown,
  permissions: readonly AdminPermission[]
) {
  return permissions.some((permission) => hasAdminPermission(role, permission));
}

export function hasAllAdminPermissions(
  role: unknown,
  permissions: readonly AdminPermission[]
) {
  return permissions.every((permission) => hasAdminPermission(role, permission));
}
