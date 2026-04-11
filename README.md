# SureDeal

SureDeal is a trust-first escrow platform for buyer/seller transactions. Funds are held until delivery is confirmed or a dispute is resolved.

## Project Stage
- Stage: Post-MVP hardening and operations readiness.
- Core escrow, dispute, payout/refund, reconciliation, notifications, and admin IAM are implemented.
- Current focus: production reliability, observability, and UX polish.

## Stack
- Next.js 16 (App Router, TypeScript)
- Prisma + PostgreSQL
- NextAuth (credentials)
- Paystack integration (funding, transfers, webhooks)
- Vitest (unit and API tests)
- Playwright (E2E browser tests)

## Implemented Scope

### Authentication and trust
- Credentials login and signup
- Email OTP verification at signup (`/auth/verify-email` + resend)
- Legacy email-link verification support for older links
- Password reset flow
- Abuse controls: route-level rate limiting + idempotency keys

### Escrow lifecycle
- Escrow create/list/detail/actions (`CREATED -> AWAITING_PAYMENT -> FUNDED -> DELIVERED -> COMPLETED/RESOLVED`)
- Manual settlement and refund retry endpoints
- Lifecycle automation for expiry/auto-release/escalation
- Reconciliation job for funding/payout/refund repair paths
- Paystack webhook replay protection via persisted provider-event dedupe

### Buyer/seller onboarding during escrow creation
- Escrow can be initiated as either buyer or seller (`initiatorRole`)
- Counterparty pre-check endpoint: `POST /api/escrows/verify-counterparty`
- If counterparty account does not exist, escrow invite is created and invitation email is sent
- Escrow invite details are returned to caller (`202 Accepted`) when onboarding is pending

### Disputes and evidence
- Dispute opening, workflow transitions, assignment, and resolution
- Evidence upload/list/download with access controls
- Escrow notes thread for buyer/seller/admin collaboration

### Admin IAM and governance
- Roles: `TRUST_ADMIN`, `OPS_ADMIN`, `SUPER_ADMIN`, plus legacy `ADMIN`
- Role-scoped command dashboards:
  - `/dashboard/admin/trust`
  - `/dashboard/admin/ops`
  - `/dashboard/admin/super`
- Router: `/dashboard/admin` redirects by role
- User governance APIs:
  - `PATCH /api/admin/users/:id/role`
  - `PATCH /api/admin/users/:id/state`
  - `POST /api/admin/users/:id/security-review`

### Admin invitation lifecycle
- Create/list: `POST/GET /api/admin/invitations`
- Detail: `GET /api/admin/invitations/:id`
- Resend: `POST /api/admin/invitations/:id/resend`
- Revoke: `POST /api/admin/invitations/:id/revoke`
- Public token resolve: `GET /api/admin/invitations/resolve?token=...`
- Accept invite: `POST /api/admin/invitations/accept`
- Acceptance UI: `/auth/admin-invite/accept?token=...`

### Operations surfaces
- Admin operations run endpoint: `POST /api/admin/lifecycle/run`
- Admin reconciliation endpoint: `POST /api/admin/reconciliation/run`
- Launch readiness endpoint: `GET /api/admin/readiness/report`
- Admin audit logs: `GET /api/admin/audit-logs`
- Finance exceptions APIs:
  - `POST /api/admin/finance/:id/manual-resolve`
  - `POST /api/admin/finance/:id/escalate`

## Deferred (not implemented in runtime)
- Phone OTP authentication
- Google OAuth login
- Automated BVN/provider KYC verification

## Prerequisites
- Node.js 20+
- npm
- Docker (for local Postgres and authenticated E2E)

## Environment
Copy `.env.example` to `.env`.

```bash
cp .env.example .env
```

### Required for local app startup
- `DATABASE_URL`
- `DIRECT_URL`
- `NEXTAUTH_URL`
- `NEXTAUTH_SECRET`
- `NEXT_PUBLIC_APP_URL`
- `PAYSTACK_SECRET_KEY`
- `DATA_ENCRYPTION_KEY` (32-byte key for app-level AES-256 field encryption)

### Commonly required for feature-complete local testing
- `PAYSTACK_PUBLIC_KEY`
- `PAYSTACK_WEBHOOK_SECRET`
- `RESEND_API_KEY`
- `RESEND_FROM_EMAIL`

### Operational and admin controls (optional but documented)
- `APP_BASE_URL`
- `RECONCILIATION_API_KEY`
- `LIFECYCLE_API_KEY`
- `READINESS_API_KEY`
- `OPS_ALERT_WEBHOOK_URL`
- `UPSTASH_REDIS_REST_URL`
- `UPSTASH_REDIS_REST_TOKEN`
- `ENABLE_TEST_SEED_ROUTES`
- `TEST_SEED_API_KEY`
- `LAUNCH_LEGAL_APPROVED`
- `LAUNCH_UNIT_ECONOMICS_POSITIVE`
- `LAUNCH_INCIDENT_DRILLS_COMPLETED`

## Local Development

### Option A: Docker Postgres
```bash
npm run db:up
npm run db:migrate:dev
npm run dev
```

### Option B: Managed Postgres (Neon/Supabase)
- Set both `DATABASE_URL` and `DIRECT_URL`.
- Keep `DIRECT_URL` as a direct non-pooler connection for Prisma migration commands.

Useful migration commands:
```bash
npm run db:migrate:status
npm run db:migrate:deploy
npm run db:migrate:baseline:resolve
```

If the app runs on a non-default port (for example `3001`), keep these aligned:
- `NEXTAUTH_URL`
- `NEXT_PUBLIC_APP_URL`
- `APP_BASE_URL` (if set)

## Testing

Unit and API tests:
```bash
npm run test
```

Coverage:
```bash
npm run test:coverage
```

E2E baseline:
```bash
npm run test:e2e
```

Authenticated E2E with Docker DB:
```bash
npm run test:e2e:auth:local
```

## Quality Gates
Run locally before shipping changes:
```bash
npm run lint
npm run test
npm run build
npm run test:e2e
```

CI runs:
- Lint
- Unit/API tests
- Build
- Playwright E2E with PostgreSQL service + `prisma migrate deploy`

## Operations and References
- Architecture: [`docs/architecture.md`](docs/architecture.md)
- Runbook: [`docs/operations-runbook.md`](docs/operations-runbook.md)
- RBAC matrix: [`docs/admin-rbac.md`](docs/admin-rbac.md)
- Milestones: [`MILESTONES.md`](MILESTONES.md)
- Implemented snapshot: [`docs/Already-Implemented_plan.md`](docs/Already-Implemented_plan.md)
