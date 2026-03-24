# SureDeal Operations Runbook

## 1. Deployment Migration Discipline
- Local schema changes: `npm run db:migrate:dev`
- Commit generated migration files in `prisma/migrations`.
- Production deploy: `npm run db:migrate:deploy`
- Migration status check: `npm run db:migrate:status`
- Legacy environments created with `prisma db push` (one-time):
  - Verify schema matches migration baseline.
  - Run `npm run db:migrate:baseline:resolve`
  - Then run `npm run db:migrate:deploy`

Never use `prisma db push` in production environments.

## 2. Health Checks
- Endpoint: `GET /api/health`
- Healthy response: HTTP `200` + `{ status: "ok" }`
- Degraded response: HTTP `503` + `{ status: "degraded" }`
- Current checks:
  - Database connectivity
  - `NEXTAUTH_SECRET` configured
  - `PAYSTACK_SECRET_KEY` configured

## 3. Alert Hooks
- Configure `OPS_ALERT_WEBHOOK_URL` to receive operational alerts.
- Alerts are emitted for:
  - Reconciliation endpoint failures
  - Lifecycle automation endpoint failures
  - Critical Paystack webhook processing failures

Payload includes event name, severity, message, context, environment, and timestamp.

## 4. Backup Procedure (PostgreSQL)

Example full backup:

```bash
pg_dump "$DATABASE_URL" --format=custom --file=suredeal-$(date +%Y%m%d-%H%M%S).dump
```

Keep backups encrypted at rest and stored in a separate region/account.

Suggested schedule:
- Full backup daily
- Keep 30 daily snapshots minimum

## 5. Restore Procedure (PostgreSQL)

Create a clean target DB, then restore:

```bash
createdb suredeal_restore
pg_restore --clean --if-exists --no-owner --dbname=postgresql://postgres:postgres@127.0.0.1:5432/suredeal_restore suredeal-YYYYMMDD-HHMMSS.dump
```

After restore:
- Run smoke checks via `GET /api/health`
- Verify recent escrows/disputes/transactions counts
- Validate admin reconciliation endpoint on small limit (`limit=10`)

## 6. Incident Checklist
- Confirm DB status and webhook ingestion first.
- Run `POST /api/admin/reconciliation/run` (admin auth or reconciliation key).
- Run `POST /api/admin/lifecycle/run` (admin auth or lifecycle key).
- Review logs for failed payout/refund transfer references.
- Trigger manual settle endpoint only after root-cause verification.
