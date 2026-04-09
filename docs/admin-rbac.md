# SureDeal Admin RBAC

## Roles
- `TRUST_ADMIN`
  - Trust workflows: disputes and KYC reviews.
- `OPS_ADMIN`
  - Platform operations: finance exceptions, lifecycle/reconciliation runs, audit review, user state enforcement.
- `SUPER_ADMIN`
  - Full governance authority across trust, ops, user role/state, and invitation management.
- `ADMIN` (legacy)
  - Backward-compatible full-access role retained for existing environments.

## Role-Scoped Dashboards
- `TRUST_ADMIN` -> `/dashboard/admin/trust`
- `OPS_ADMIN` -> `/dashboard/admin/ops`
- `SUPER_ADMIN` and legacy `ADMIN` -> `/dashboard/admin/super`
- `/dashboard/admin` auto-routes to the correct role dashboard.

## Permission Map
- `DISPUTE_MANAGE` -> `TRUST_ADMIN`, `SUPER_ADMIN`, `ADMIN`
- `KYC_MANAGE` -> `TRUST_ADMIN`, `SUPER_ADMIN`, `ADMIN`
- `FINANCE_MANAGE` -> `OPS_ADMIN`, `SUPER_ADMIN`, `ADMIN`
- `OPERATIONS_RUN` -> `OPS_ADMIN`, `SUPER_ADMIN`, `ADMIN`
- `AUDIT_READ` -> `OPS_ADMIN`, `SUPER_ADMIN`, `ADMIN`
- `ESCROW_FORCE_ACTIONS` -> `OPS_ADMIN`, `SUPER_ADMIN`, `ADMIN`
- `MANAGE_USER_STATE` -> `OPS_ADMIN`, `SUPER_ADMIN`, `ADMIN`
- `MANAGE_USER_ROLES` -> `SUPER_ADMIN`, `ADMIN`
- `MANAGE_INVITATIONS` -> `SUPER_ADMIN`, `ADMIN`
- `ESCROW_GLOBAL_READ` -> all admin roles
- `TRANSACTION_GLOBAL_READ` -> all admin roles

## Governance Safety Guards
- Self-role change is blocked.
- Self-suspend/ban is blocked.
- Demoting or disabling the last super-tier account is blocked.
- Suspended/banned accounts have active sessions revoked.

## Invitation Governance
- Invitation lifecycle status: `PENDING`, `ACCEPTED`, `REVOKED`, `EXPIRED`.
- Invitation actions are audit-logged.
- Acceptance supports both:
  - Existing account claim (email-match + verified email required)
  - New account creation and role assignment

## Implementation References
- RBAC logic: `src/lib/rbac.ts`
- Role dashboard mapping: `src/lib/admin-dashboard.ts`
- Invitation utilities: `src/lib/admin-invitations.ts`
