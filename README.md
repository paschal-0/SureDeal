# SureDeal

SureDeal is an escrow fintech platform that protects online transactions by holding buyer funds until delivery is confirmed or a dispute is resolved.

## Stack
- Next.js 16 (App Router, TypeScript)
- Prisma + PostgreSQL
- NextAuth (credentials)
- Paystack integration (funding + transfer webhooks)
- Vitest (unit/API tests)
- Playwright (E2E browser tests)

## Prerequisites
- Node.js 20+
- npm
- Docker (for local PostgreSQL and authenticated E2E)

## Environment
Copy `.env.example` to `.env` and set values:

```bash
cp .env.example .env
```

At minimum, set:
- `DATABASE_URL`
- `NEXTAUTH_URL`
- `NEXTAUTH_SECRET`
- `PAYSTACK_SECRET_KEY`
- `NEXT_PUBLIC_APP_URL`

## Local Development
Start database (Docker):

```bash
npm run db:up
npm run db:migrate:dev
```

If this fails, start Docker Desktop first and retry.
For E2E, `db:up:e2e` now waits for Postgres health and prints container logs on timeout.

Start app:

```bash
npm run dev
```

Open `http://localhost:3000`.

## Testing
Unit/API tests:

```bash
npm run test
```

Coverage:

```bash
npm run test:coverage
```

E2E baseline (landing/auth/guards):

```bash
npm run test:e2e
```

Authenticated E2E with DB-backed seeding:

```bash
npm run test:e2e:auth:local
```

Notes:
- `test:e2e:auth:local` expects Docker running.
- Auth E2E seeding uses direct Prisma writes via `E2E_DATABASE_URL`.
- E2E DB URLs use `127.0.0.1` to avoid localhost/IPv6 resolution issues on some Docker setups.
- Financial reconciliation endpoint: `POST /api/admin/reconciliation/run` (admin auth, or `x-reconciliation-key` when `RECONCILIATION_API_KEY` is set).
- Lifecycle automation endpoint: `POST /api/admin/lifecycle/run` (admin auth, or `x-lifecycle-key` when `LIFECYCLE_API_KEY` is set).
  - Supports optional payload key `disputeEscalationDays` for manual SLA override when running the job.
- Manual settlement/refund endpoints:
  - `POST /api/escrows/:id/settle` (buyer/admin)
  - `POST /api/escrows/:id/refund` (buyer/admin, escrow must be in refund-resolution flow)
- Health endpoint: `GET /api/health`.
- Admin dashboard:
  - `/dashboard/admin/operations` for manual lifecycle/reconciliation runs and recent operation summaries.
  - `/dashboard/admin/finance` for pending/failed payout/refund exception triage and retries.
- User dashboard:
  - `/dashboard/notifications` for full notification history with mark-read controls.
- Payment callback UX:
  - `/escrow/payment/verify?reference=...` verifies payment status and applies funding transition when confirmed.
  - Verification enforces buyer ownership, escrow context match, and provider customer-email consistency before applying funding.
- Notifications endpoint:
  - `GET /api/notifications` (paginated list + unread count)
  - `PATCH /api/notifications` (`{ markAll: true }` or `{ ids: [...] }`)
  - `GET /api/users/me/notification-preferences`
  - `PATCH /api/users/me/notification-preferences` (`inAppEnabled`, `emailEnabled`, `smsEnabled`)
  - Transactions endpoint:
    - `GET /api/transactions` (supports `page`, `limit`, `type`, `status`, `escrowId`, `from`, `to`; admins may also filter by `userId`)
    - `GET /api/transactions/export` (CSV export with the same filters; role-scoped access)
  - Admin KYC review endpoint: `PATCH /api/admin/users/:id/kyc` (admin only)
  - Admin audit logs endpoint: `GET /api/admin/audit-logs` (admin only)
  - Admin dispute status workflow endpoint: `PATCH /api/admin/disputes/:id/status` (`UNDER_REVIEW`, `EVIDENCE_REQUESTED`, `ESCALATED`)
- Dispute evidence endpoints:
  - `POST/GET /api/disputes/:id/evidence`
  - `GET /api/disputes/:id/evidence/:evidenceId/download` (auth-protected download)
- Evidence storage defaults to local filesystem (`EVIDENCE_STORAGE_MODE=local`) and can be switched to Cloudinary (`EVIDENCE_STORAGE_MODE=cloudinary` + Cloudinary env vars).
- Auth hardening endpoints:
  - `POST /api/auth/forgot-password`
  - `POST /api/auth/reset-password`
  - `GET /auth/verify-email?email=...&token=...`
- Profile endpoint:
  - `PATCH /api/users/me` verifies bank account details (bank code + account number) with Paystack and stores provider-resolved account name when bank fields are updated.
- Email verification enforcement can be toggled with `ENFORCE_EMAIL_VERIFICATION=1`.
- Transactional notification emails can be toggled with `EMAIL_NOTIFICATIONS_ENABLED=0|1` (default enabled).
- Optional SMS notifications for critical events can be enabled with:
  - `SMS_NOTIFICATIONS_ENABLED=1`
  - `TERMII_API_KEY`
  - `TERMII_SENDER_ID`
- High-value escrow KYC enforcement threshold: `KYC_REQUIRED_MIN_AMOUNT_NGN` (default `100000`)
- Dispute SLA escalation threshold for lifecycle automation: `DISPUTE_ESCALATION_DAYS` (default `3`)
- Operational alert hook can be enabled with `OPS_ALERT_WEBHOOK_URL`.
- Sensitive write endpoints support optional `Idempotency-Key` headers (8-128 chars, letters/numbers/`:`/`_`/`-`) for safe retries.
- For cleanup, stop DB with:

```bash
npm run db:down:e2e
```

## Quality Gates
Run all local checks:

```bash
npm run lint
npm run test
npm run build
npm run test:e2e
```

CI executes:
- Lint
- Unit/API tests
- Build
- Playwright E2E (with PostgreSQL service + `prisma migrate deploy`)

## Operations
- Runbook: [`docs/operations-runbook.md`](docs/operations-runbook.md)
- Migration commands:
  - `npm run db:migrate:dev`
  - `npm run db:migrate:deploy`
  - `npm run db:migrate:status`
  - `npm run db:migrate:baseline:resolve` (one-time baseline for legacy environments created with `db push`)
