# SureDeal Operations Runbook

## 1. Deployment and Migration Discipline
- Local schema changes: `npm run db:migrate:dev`
- Commit generated migrations in `prisma/migrations`
- Production deploy: `npm run db:migrate:deploy`
- Migration status check: `npm run db:migrate:status`

Important:
- Use `DIRECT_URL` for migration reliability on managed Postgres (for example Neon pooler setups).
- Use `DATABASE_URL` for runtime Prisma queries.
- Never use `prisma db push` in production.

Legacy environments created with `db push` (one-time recovery):
- Verify schema parity
- Run `npm run db:migrate:baseline:resolve`
- Then run `npm run db:migrate:deploy`

## 2. Health Checks
- Endpoint: `GET /api/health`
- Healthy: `200` with `{ status: "ok" }`
- Degraded: `503` with `{ status: "degraded" }`
- Current checks:
  - Database connectivity
  - `NEXTAUTH_SECRET` presence
  - `PAYSTACK_SECRET_KEY` presence

## 3. Alert Hooks
- Configure `OPS_ALERT_WEBHOOK_URL`.
- Alerts are emitted for:
  - Reconciliation endpoint failures
  - Lifecycle automation failures
  - Critical Paystack webhook processing failures

Alert payload includes event name, severity, message, context, environment, and timestamp.

## 4. Scheduled/Manual Ops Jobs
- Reconciliation: `POST /api/admin/reconciliation/run`
  - Auth: admin session with `OPERATIONS_RUN` permission or `x-reconciliation-key`
- Lifecycle: `POST /api/admin/lifecycle/run`
  - Auth: admin session with `OPERATIONS_RUN` permission or `x-lifecycle-key`
  - Optional payload: `disputeEscalationDays`

## 5. Launch Readiness Gate
- Endpoint: `GET /api/admin/readiness/report`
- Auth:
  - Admin session (`OPERATIONS_RUN` permission)
  - `x-readiness-key` when `READINESS_API_KEY` is configured
- Optional query: `lookbackDays` (7-180, default 30)

Example:
```bash
curl -H "x-readiness-key: $READINESS_API_KEY" \
  "https://<host>/api/admin/readiness/report?lookbackDays=30"
```

Response includes:
- `decision`: `GO | CONDITIONAL_GO | NO_GO`
- `gates`: critical/high gate statuses
- `metrics`: measured values used in gate computation

Manual gate env flags:
- `LAUNCH_LEGAL_APPROVED=0|1`
- `LAUNCH_UNIT_ECONOMICS_POSITIVE=0|1`
- `LAUNCH_INCIDENT_DRILLS_COMPLETED=<number>`

## 6. Admin Provisioning Flow
Admin onboarding is invitation-driven (no direct public admin signup):
- Create/list invites: `POST/GET /api/admin/invitations`
- Resolve token state: `GET /api/admin/invitations/resolve?token=...`
- Accept invite: `POST /api/admin/invitations/accept`
- Resend/revoke: `POST /api/admin/invitations/:id/resend`, `POST /api/admin/invitations/:id/revoke`

Operational notes:
- Invite lifecycle is audited in `admin_audit_logs`
- Expired pending invites are promoted to `EXPIRED` on reads
- Existing-account acceptance requires matching signed-in email and verified email status

## 7. Account Governance Operations
- User role update: `PATCH /api/admin/users/:id/role`
- User state update (active/suspended/banned): `PATCH /api/admin/users/:id/state`
- Security review finalize: `POST /api/admin/users/:id/security-review`

Safety controls:
- Self-role change is blocked
- Self-suspend/ban is blocked
- Last super-tier admin demotion/disable is blocked
- Session invalidation occurs when accounts are suspended/banned

## 8. Backup Procedure (PostgreSQL)
Example full backup:
```bash
pg_dump "$DIRECT_URL" --format=custom --file=suredeal-$(date +%Y%m%d-%H%M%S).dump
```

Recommended:
- Full backup daily
- Retain at least 30 daily snapshots
- Encrypt at rest and store in separate region/account

## 9. Restore Procedure (PostgreSQL)
Create a clean target DB, then restore:
```bash
createdb suredeal_restore
pg_restore --clean --if-exists --no-owner \
  --dbname=postgresql://postgres:postgres@127.0.0.1:5432/suredeal_restore \
  suredeal-YYYYMMDD-HHMMSS.dump
```

After restore:
- Run `GET /api/health`
- Verify escrow/dispute/transaction counts
- Run a low-impact reconciliation pass (`limit=10`)

## 10. Incident Checklist
1. Confirm database connectivity and webhook ingestion first.
2. Run reconciliation job and review failed records.
3. Run lifecycle job and confirm stale transitions are repaired.
4. Inspect finance exception queue and audit logs.
5. Use manual settle/refund/finance resolution endpoints only after root-cause verification.
