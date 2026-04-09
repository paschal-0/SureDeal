# SureDeal Architecture

Last updated: 2026-04-09
Status: Active architecture baseline (post-MVP hardening phase)

## 1. Purpose
This document is the source of truth for SureDeal technical and system architecture.
It defines how the platform is composed, deployed, secured, observed, and scaled.

Related documents:
- Product blueprint: `implementation_plan.md`
- Runtime setup and feature index: `README.md`
- Operations procedures: `docs/operations-runbook.md`
- Role and permission model: `docs/admin-rbac.md`

## 2. Scope and Context
SureDeal is a trust-first escrow platform for buyer/seller transactions.
Funds are held until one of these paths is completed:
- Buyer confirms delivery -> release to seller
- Dispute is resolved -> release or refund by admin decision

The current architecture is a modular monolith built on Next.js App Router with strict module boundaries and API-level governance.

## 3. C4 Level 1 (System Context)
```mermaid
flowchart LR
  buyer[Buyer] --> app[SureDeal Web App]
  seller[Seller] --> app
  admin[Admin Operators] --> app

  app --> paystack[Paystack]
  app --> postgres[(PostgreSQL)]
  app --> email[Resend]
  app --> storage[Cloudinary or S3]
  app --> sms[Termii Optional]
  app --> redis[Upstash Redis Optional]
```

## 4. C4 Level 2 (Container View)
```mermaid
flowchart TB
  subgraph Browser[Client]
    ui[Next.js UI Routes]
  end

  subgraph App[Next.js Server Runtime]
    api[Route Handlers /api/*]
    auth[Auth and Session Layer]
    domain[Domain Services\nEscrow, Dispute, Reconciliation, IAM]
    ops[Ops Services\nReadiness, Lifecycle, Audit]
  end

  db[(PostgreSQL + Prisma)]
  psp[Paystack]
  mail[Resend]
  files[Cloudinary or S3]
  cache[Redis Optional]

  ui --> api
  api --> auth
  api --> domain
  api --> ops
  domain --> db
  ops --> db
  auth --> db
  api --> psp
  api --> mail
  api --> files
  api --> cache
```

## 5. Module Architecture (Code-Level)
Primary modules and responsibilities:
- `src/lib/auth.ts`, `src/lib/auth-tokens.ts`
  - Credentials auth, signup email OTP verification, session token shaping.
- `src/lib/escrow-engine.ts`
  - Escrow state machine and transition guardrails.
- `src/lib/payments.ts`
  - Payment initialization and provider integration primitives.
- `src/lib/reconciliation.ts`
  - Funding/payout/refund mismatch detection and repair workflows.
- `src/lib/rbac.ts`, `src/lib/admin-dashboard.ts`, `src/lib/admin-invitations.ts`
  - Role permissions, admin routing, invitation lifecycle logic.
- `src/lib/idempotency.ts`
  - Persisted idempotency keys and replay-safe responses.
- `src/lib/rate-limit.ts`
  - Redis-backed rate limiting with in-memory fallback.

API layers:
- User and escrow APIs in `src/app/api/escrows/*`, `src/app/api/disputes/*`, `src/app/api/transactions/*`
- Provider webhook in `src/app/api/webhooks/paystack/route.ts`
- Admin IAM and operations in `src/app/api/admin/*`

## 6. Data Architecture
Primary entities (Prisma):
- Identity: `User`, `Account`, `Session`, `VerificationToken`
- Escrow: `Escrow`, `EscrowStatusHistory`, `EscrowInvite`, `EscrowNote`
- Financial: `Transaction`, `IdempotencyRequest`, `ProviderWebhookEvent`
- Disputes: `Dispute`, `Evidence`
- Governance: `AdminInvitation`, `AdminAuditLog`, `Notification`, `NotificationPreference`

Key integrity controls:
- Unique payment and transaction references
- Unique provider webhook dedupe key (`ProviderWebhookEvent.dedupeKey`)
- Idempotency uniqueness by actor/scope/key (`IdempotencyRequest`)
- Role and account state controls at auth + API authorization layers

## 7. Trust Boundaries and Security Controls
Trust boundaries:
1. Public client -> server API
2. Server -> external providers (Paystack, email, file storage)
3. Admin users -> privileged routes and commands
4. Scheduled/system callers -> protected operations endpoints

Control map:
- Authentication: NextAuth credentials + OTP verification at signup
- Authorization: RBAC permissions (`TRUST_ADMIN`, `OPS_ADMIN`, `SUPER_ADMIN`, legacy `ADMIN`)
- Abuse protection: route-level rate limiting + idempotency keys
- Webhook hardening: signature verification + replay dedupe persistence
- Sensitive action traceability: `AdminAuditLog`
- Session safety: state-change enforced session invalidation for suspended/banned accounts
- Input contracts: schema validation on route payloads

## 8. Critical Data Flows

### 8.1 Escrow creation with counterparty onboarding
```mermaid
sequenceDiagram
  participant U as Initiator (Buyer or Seller)
  participant API as Escrow API
  participant DB as PostgreSQL
  participant M as Email Service

  U->>API: POST /api/escrows/verify-counterparty
  API->>DB: Resolve counterparty by email
  alt Counterparty exists
    U->>API: POST /api/escrows
    API->>DB: Create Escrow + initial history
    API-->>U: Escrow created
  else Counterparty missing
    U->>API: POST /api/escrows
    API->>DB: Create EscrowInvite (pending)
    API->>M: Send invite email
    API-->>U: 202 pending_onboarding
  end
```

### 8.2 Funding confirmation and replay-safe webhook
```mermaid
sequenceDiagram
  participant PSP as Paystack
  participant WH as Webhook API
  participant DB as PostgreSQL
  participant E as Escrow Engine

  PSP->>WH: POST /api/webhooks/paystack
  WH->>WH: Verify signature
  WH->>DB: Insert ProviderWebhookEvent(dedupeKey)
  alt First-seen event
    WH->>E: Apply funding transition
    E->>DB: Update Escrow + Transaction + History
    WH->>DB: Mark ProviderWebhookEvent PROCESSED
  else Duplicate event
    WH-->>PSP: Ack duplicate (no-op)
  end
```

### 8.3 Dispute handling
```mermaid
sequenceDiagram
  participant P as Buyer or Seller
  participant API as Dispute API
  participant DB as PostgreSQL
  participant A as Trust Admin

  P->>API: Open dispute + evidence refs
  API->>DB: Create Dispute + set Escrow DISPUTED
  A->>API: Assign and review
  A->>API: Resolve buyer or seller
  API->>DB: Persist decision + escrow transition + audit log
```

### 8.4 Admin invitation lifecycle
```mermaid
sequenceDiagram
  participant SA as Super Admin
  participant IAM as Invitation API
  participant DB as PostgreSQL
  participant I as Invitee

  SA->>IAM: POST /api/admin/invitations
  IAM->>DB: Create PENDING invitation + token hash
  IAM-->>SA: Invite link/token issued
  I->>IAM: GET resolve + POST accept
  IAM->>DB: Validate status/expiry/email match, apply role
  IAM->>DB: Mark ACCEPTED + write AdminAuditLog
```

## 9. Deployment Architecture

### 9.1 Runtime topology
- Web runtime: Next.js server deployment (Vercel or equivalent)
- Primary database: PostgreSQL (Neon/Supabase/self-managed)
- Optional cache/rate-limit backend: Upstash Redis REST
- External integrations:
  - Paystack (payments and webhooks)
  - Resend (transactional email)
  - Cloudinary or S3 (evidence assets)
  - Termii optional (SMS)

### 9.2 Environment strategy
- Local: `.env`, Docker-backed PostgreSQL optional
- Hosted non-prod: isolated DB + dedicated provider credentials
- Production: separate DB, secrets, and webhook endpoints

### 9.3 Migration strategy
- Use Prisma migrations (`migrate dev`, `migrate deploy`)
- Use `DIRECT_URL` for migration reliability on managed Postgres
- Never run `prisma db push` in production

## 10. Reliability and Operability Design
Implemented control surfaces:
- Health endpoint: `GET /api/health`
- Reconciliation job: `POST /api/admin/reconciliation/run`
- Lifecycle job: `POST /api/admin/lifecycle/run`
- Readiness report: `GET /api/admin/readiness/report`
- Audit query surface: `GET /api/admin/audit-logs`

Operational principles:
- Critical writes should be idempotent or dedupe-safe
- Financial exceptions are triaged and manually recoverable
- Operator actions are audit logged

## 11. Non-Functional Requirements

### 11.1 SLO targets (initial production baseline)
- API availability SLO: 99.90% monthly for user-facing critical APIs
- Admin ops API availability SLO: 99.50% monthly
- P95 latency:
  - Read APIs: <= 600 ms
  - Critical write APIs: <= 1200 ms
- Webhook processing:
  - 99% processed or safely queued/retriable within 60 seconds

### 11.2 Data durability and continuity targets
- RPO target: <= 15 minutes
- RTO target: <= 4 hours
- Backups: daily full backup, retained at least 30 days
- Restore drill cadence: at least monthly in non-production, quarterly with production-grade procedure

### 11.3 Security posture targets
- Zero unaudited privileged mutations
- 100% of privileged APIs behind RBAC checks
- 100% of provider webhook handlers signature-verified and replay-protected

## 12. Scaling Strategy
Short term (current architecture):
- Scale stateless app instances horizontally
- Keep DB and provider call paths as primary bottleneck focus
- Use Redis-backed rate limiting in multi-instance environments

Mid term (modular extraction triggers):
- Extract reconciliation/ops workers when job load materially affects request latency
- Extract notification delivery workers when throughput exceeds request lifecycle budget

Long term:
- Evaluate service split by financial domain and dispute domain only after clear workload thresholds

## 13. Known Risks and Gaps
- Some architecture targets are policy-level and need continuous validation by test and ops drills.
- Rate limit resilience depends on Redis availability for strict multi-instance consistency.
- Provider outage handling and retry semantics must remain regularly tested under failure simulation.

## 14. Architecture Decision Log
- ADR-001: Modular monolith first, service extraction later by measured trigger.
- ADR-002: Paystack as primary payment provider for initial market fit.
- ADR-003: Invitation-driven admin provisioning; no public admin signup.
- ADR-004: Persisted webhook dedupe and idempotency records over in-memory-only guards.
- ADR-005: Role-scoped admin dashboards with permission-level API enforcement.

## 15. Ownership and Change Control
- Architecture owner: platform engineering lead
- Update trigger events:
  - New external dependency
  - New privileged workflow
  - Data model change affecting money movement or IAM
  - Any SLO/RTO/RPO target change
- Review cadence: every release milestone or at least monthly
