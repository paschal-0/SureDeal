# SureDeal — Escrow Fintech Platform: Refined Project Blueprint & Implementation Plan

> A trust-first escrow platform that eliminates fraud in online transactions by holding funds securely until both parties fulfill their obligations.

---

## Problem Statement

Online buying/selling in emerging markets (especially Nigeria and across Africa) is plagued by scams. Buyers lose money to fake sellers; sellers ship goods without receiving payment. There is no neutral, affordable, easily embeddable trust layer. SureDeal solves this by providing **escrow-as-a-service** — a platform and API that any marketplace, freelance platform, or individual transaction can use.

---

## What Makes This Blueprint Better Than the Original

The original idea sheet is excellent as a technical architecture reference. This refined version improves it by:

1. **Prioritizing ruthlessly for MVP** — strips away enterprise features (multi-currency, CQRS, event sourcing, Kafka) that add complexity without delivering core value early.
2. **Choosing a concrete tech stack** — instead of listing options, commits to a stack optimized for solo/small-team development speed.
3. **Adding a real user-facing product** — the original focused on APIs; this adds a consumer-facing web app so real people (not just developers) can use SureDeal from day one.
4. **Simplifying the financial model** — uses a practical single-entry ledger with audit trail for MVP, graduating to full double-entry when the volume justifies it.
5. **Defining the actual screens and flows** — so we can build, not just plan.

---

## Target Users (MVP)

| Segment | Example Use Case |
|---|---|
| **P2P marketplace** | Buying a phone from someone on Twitter/Instagram |
| **Freelancer deals** | Paying for a design job — release when delivered |
| **Vehicle/property** | Holding deposit during inspection period |
| **Small business B2C** | Online store wants to offer "pay with escrow" |

---

## Core User Flow

```
Buyer creates escrow ? System generates payment link ? Buyer pays ?
Funds held in SureDeal ? Seller delivers ? Buyer confirms ?
Funds released to Seller (minus fee)
```

**Dispute path:** If buyer is unhappy ? Opens dispute ? Evidence uploaded ? Admin reviews ? Decision (refund or release).

---

## Tech Stack (Committed)

| Layer | Technology | Why |
|---|---|---|
| **Frontend** | Next.js 16 (App Router) + TypeScript | SSR, great DX, easy deployment |
| **Styling** | Tailwind CSS + shadcn/ui | Beautiful components, fast iteration |
| **Backend API** | Next.js API Routes (initially) | Monorepo simplicity for MVP |
| **Database** | PostgreSQL (via Supabase or Neon) | Reliable, great for financial data |
| **ORM** | Prisma | Type-safe DB access |
| **Auth** | NextAuth.js (Auth.js v5) | Credentials + signup email OTP (phone OTP/OAuth deferred) |
| **Payments** | Paystack / Flutterwave | Nigerian PSP — cards, bank transfer, USSD |
| **File Storage** | Cloudinary or S3 | Evidence uploads for disputes |
| **Email/SMS** | Resend (email) + Termii (SMS) | Notifications & OTP |
| **Deployment** | Vercel + Supabase | Fast, scalable, affordable |
| **Monitoring** | Sentry + Vercel Analytics | Error tracking + performance |

---

## Architecture (MVP — Simplified)

> [!IMPORTANT]
> For MVP, we use a **modular monolith** (Next.js full-stack) instead of microservices. This keeps development fast and deployment simple. Services are separated by module/folder, not by network boundary. We can extract services later when scale demands it.

```
+---------------------------------------------+
¦               Next.js Application            ¦
¦  +----------+ +----------+ +--------------+ ¦
¦  ¦  Pages/   ¦ ¦  API     ¦ ¦  Server      ¦ ¦
¦  ¦  UI       ¦ ¦  Routes  ¦ ¦  Actions     ¦ ¦
¦  +----------+ +----------+ +--------------+ ¦
¦  +------------------------------------------+¦
¦  ¦           Core Modules                    ¦¦
¦  ¦  +--------+ +---------+ +------------+  ¦¦
¦  ¦  ¦ Escrow ¦ ¦ Ledger  ¦ ¦  Payments  ¦  ¦¦
¦  ¦  ¦ Engine ¦ ¦ Service ¦ ¦  Adapter   ¦  ¦¦
¦  ¦  +--------+ +---------+ +------------+  ¦¦
¦  ¦  +--------+ +---------+ +------------+  ¦¦
¦  ¦  ¦Dispute ¦ ¦  Auth/  ¦ ¦ Notifica-  ¦  ¦¦
¦  ¦  ¦Manager ¦ ¦  KYC    ¦ ¦   tions    ¦  ¦¦
¦  ¦  +--------+ +---------+ +------------+  ¦¦
¦  +------------------------------------------+¦
¦  +------------------------------------------+¦
¦  ¦  Prisma ORM ? PostgreSQL                 ¦¦
¦  +------------------------------------------+¦
+---------------------------------------------+
         ¦                    ¦
    +---------+          +---------+
    ¦Paystack ¦          ¦   S3/   ¦
    ¦  API    ¦          ¦  Cloud  ¦
    +---------+          +---------+
```

---

## Data Model (Prisma Schema — Core Tables)

### Users & Auth
- `User` — id, email, phone, name, role (BUYER/SELLER/ADMIN), kycStatus, createdAt
- `Account` / `Session` / `VerificationToken` — NextAuth tables

### Escrow Core
- `Escrow` — id, title, description, amount, currency, fee, status (enum), buyerId, sellerId, paymentReference, expiresAt, createdAt, updatedAt, metadata
- `EscrowStatusHistory` — id, escrowId, fromStatus, toStatus, changedBy, reason, createdAt (full audit trail)

### Financial
- `Transaction` — id, escrowId, type (FUNDING/RELEASE/REFUND/FEE), amount, currency, reference, status, createdAt, metadata
- Reconciliation/audit records for provider-event tracking, exception recovery, and settlement/refund traceability

### Disputes
- `Dispute` — id, escrowId, openedBy, reason (enum), description, status, adminDecision, resolvedAt, createdAt
- `Evidence` — id, disputeId, uploadedBy, fileUrl, fileHash, fileType, createdAt

### Notifications
- `Notification` — id, userId, type, title, message, read, createdAt

---

## Escrow State Machine (Refined)

```mermaid
stateDiagram-v2
    [*] --> CREATED: Buyer creates escrow
    CREATED --> AWAITING_PAYMENT: Payment link generated
    AWAITING_PAYMENT --> FUNDED: Payment confirmed (webhook)
    AWAITING_PAYMENT --> EXPIRED: Payment deadline passed
    FUNDED --> DELIVERED: Seller marks delivered
    DELIVERED --> COMPLETED: Buyer confirms delivery
    DELIVERED --> DISPUTED: Buyer disputes
    FUNDED --> DISPUTED: Buyer or Seller disputes
    DISPUTED --> RESOLVED_RELEASE: Admin releases to seller
    DISPUTED --> RESOLVED_REFUND: Admin refunds buyer
    COMPLETED --> SETTLED: Payout sent to seller
    RESOLVED_RELEASE --> SETTLED: Payout sent to seller
    RESOLVED_REFUND --> REFUNDED: Refund sent to buyer
    EXPIRED --> [*]
    SETTLED --> [*]
    REFUNDED --> [*]
```

**Key transitions:**
- `CREATED ? AWAITING_PAYMENT` — automatic when escrow is created
- `AWAITING_PAYMENT ? FUNDED` — triggered by Paystack webhook
- `DELIVERED ? COMPLETED` — buyer confirms (or auto-confirm after N days)
- `COMPLETED ? SETTLED` — background job initiates payout
- Auto-timeout: if buyer doesn't confirm within X days after delivery, auto-release

---

## Key Screens (Web App)

| Screen | Description |
|---|---|
| **Landing Page** | Hero explaining escrow, trust badges, how-it-works, CTA |
| **Sign Up / Login** | Credentials + email OTP verification (phone OTP/OAuth planned) |
| **Dashboard** | Overview of active escrows, recent transactions, balance |
| **Create Escrow** | Form: title, amount, seller info, description, deadline |
| **Escrow Detail** | Status timeline, actions (fund/confirm/dispute), chat-like notes |
| **Payment Page** | Paystack checkout embedded for funding |
| **Dispute Center** | Open disputes, upload evidence, view admin decisions |
| **Admin Panel** | Dispute queue, user management, transaction logs, manual actions |
| **Settings/Profile** | KYC upload, notification preferences, payout bank details |

---

## Fee Model

| Transaction Size | Fee | Minimum |
|---|---|---|
| ?0 – ?50,000 | 2.5% | ?250 |
| ?50,001 – ?500,000 | 2.0% | — |
| ?500,001+ | 1.5% | — |

Fees are deducted from the **seller's payout** at release time. Buyer pays the full amount. Refunds return the full amount to the buyer (SureDeal absorbs the payment gateway fee on refunds to build trust).

---

## Security & Compliance (MVP-Appropriate)

- **Auth**: Credentials auth, email OTP verification at signup, bcrypt password hashing, JWT sessions
- **KYC**: Threshold-based gating + admin review in MVP; automated BVN provider integration is a planned expansion
- **Data**: PII encrypted at rest (Supabase handles this), HTTPS everywhere
- **Webhooks**: Paystack webhook signature verification
- **RBAC**: Admin-only routes protected by middleware
- **Audit Trail**: Every escrow state change logged with timestamp, actor, and reason

---

## Proposed Changes (Implementation)

### Phase 1 — Project Setup & Core Infrastructure

#### [NEW] Project scaffolding
- Initialize Next.js 16 project with TypeScript, Tailwind CSS, ESLint
- Set up project folder structure (`/src/app`, `/src/lib`, `/src/components`, `/src/modules`)
- Configure Prisma with PostgreSQL connection
- Set up environment variables template

#### [NEW] [prisma/schema.prisma](file:///c:/Users/LENOVO/Documents/SureDeal/prisma/schema.prisma)
- Define core data models: User, Escrow, EscrowStatusHistory, Transaction, Dispute, Evidence, Notification
- Extend with operations/governance models: WebhookEvent, EscrowInvite, AdminInvitation, AdminAuditLog
- Define enums: EscrowStatus, TransactionType, DisputeReason, UserRole, KycStatus

#### [NEW] [src/lib/escrow-engine.ts](file:///c:/Users/LENOVO/Documents/SureDeal/src/lib/escrow-engine.ts)
- Implement escrow state machine with valid transitions
- Enforce business rules (who can trigger which transition)
- Auto-timeout logic

#### [NEW] [src/lib/payments.ts](file:///c:/Users/LENOVO/Documents/SureDeal/src/lib/payments.ts)
- Paystack integration: initialize transaction, verify payment, initiate transfer
- Webhook handler with signature verification

#### [NEW] [src/lib/reconciliation.ts](file:///c:/Users/LENOVO/Documents/SureDeal/src/lib/reconciliation.ts)
- Reconciliation pass for funding/payout/refund mismatches
- Exception reporting + recovery hooks for operator action

---

### Phase 2 — API Routes

#### [NEW] [src/app/api/escrows/route.ts](file:///c:/Users/LENOVO/Documents/SureDeal/src/app/api/escrows/route.ts)
- `POST` — Create escrow
- `GET` — List escrows (filtered by user, status)

#### [NEW] [src/app/api/escrows/[id]/route.ts](file:///c:/Users/LENOVO/Documents/SureDeal/src/app/api/escrows/%5Bid%5D/route.ts)
- `GET` — Get escrow details
- `PATCH` — Update status (confirm delivery, etc.)

#### [NEW] [src/app/api/escrows/[id]/fund/route.ts](file:///c:/Users/LENOVO/Documents/SureDeal/src/app/api/escrows/%5Bid%5D/fund/route.ts)
- `POST` — Initialize payment via Paystack

#### [NEW] [src/app/api/escrows/[id]/dispute/route.ts](file:///c:/Users/LENOVO/Documents/SureDeal/src/app/api/escrows/%5Bid%5D/dispute/route.ts)
- `POST` — Open dispute with evidence

#### [NEW] [src/app/api/webhooks/paystack/route.ts](file:///c:/Users/LENOVO/Documents/SureDeal/src/app/api/webhooks/paystack/route.ts)
- Paystack webhook handler — verify signature, update escrow status

---

### Phase 3 — Frontend Pages

#### [NEW] Landing page, auth pages, dashboard, escrow creation, escrow detail, dispute center, admin panel
- All built with Next.js App Router, Server Components where possible
- shadcn/ui components for consistent, beautiful UI
- Responsive design (mobile-first — many users will access via phone)

---

## Plan Alignment Notes

> [!IMPORTANT]
> **Current stack alignment**: Runtime is **Next.js + Tailwind + shadcn/ui + Prisma + PostgreSQL**, consistent with this blueprint direction.

> [!IMPORTANT]
> **Payment provider alignment**: Runtime uses **Paystack** as primary PSP, with provider-agnostic extension still possible later.

---

## 24) Document Output & Print Contract Addendum (Backend-Safe)

This section maps directly to `docs/redesign_plan.md` section `23-25` and defines the engineering contract for reusable receipts/printouts.

### Scope
- One canonical document engine for:
- payment receipts (funding, payout, refund),
- escrow summary printouts,
- transaction confirmations,
- dispute outcome reports,
- admin governance/audit extracts.
- Output formats:
- in-app print preview HTML,
- downloadable PDF (A4 + US Letter),
- printer-safe layout.

### Canonical Document Envelope (Required)
- Every generated document must conform to one normalized envelope so the template renderer remains generic.

```ts
type DocumentKind =
  | "PAYMENT_RECEIPT"
  | "ESCROW_SUMMARY"
  | "TRANSACTION_CONFIRMATION"
  | "DISPUTE_REPORT"
  | "ADMIN_AUDIT_EXTRACT";

type DocumentAudience = "EXTERNAL" | "INTERNAL";

interface DocumentEnvelope {
  id: string; // public doc id (e.g., DOC-XXXX)
  kind: DocumentKind;
  audience: DocumentAudience;
  title: string;
  statusLabel: string; // FUNDED, SETTLED, REFUNDED, RESOLVED, etc.
  generatedAtIso: string;
  generatedBy: {
    actorId?: string;
    actorName: string;
    actorRole?: string;
    source: "SYSTEM" | "USER" | "ADMIN";
  };
  verification: {
    shortCode: string; // human-readable reference
    hash: string; // immutable checksum of normalized payload
    verifyUrl: string; // e.g. /verify-doc?code=...
  };
  parties: Array<{
    role: string; // BUYER, SELLER, PAYER, PAYEE, ADMIN, TARGET, etc.
    name: string;
    email?: string;
    idRef?: string;
  }>;
  financialSummary?: {
    currency: "NGN";
    subtotalMinor: bigint;
    feeMinor?: bigint;
    netMinor?: bigint;
    lines: Array<{ label: string; amountMinor: bigint }>;
  };
  detailRows: Array<{ key: string; value: string }>;
  lineItems?: Array<{
    description: string;
    qty?: number;
    unitAmountMinor?: bigint;
    totalAmountMinor: bigint;
  }>;
  timeline?: Array<{ atIso: string; label: string; note?: string }>;
  notes?: string[];
  legal?: {
    disclaimer?: string;
    supportContact?: string;
    internalStamp?: "INTERNAL_COPY" | null;
  };
}
```

### Render Architecture (Modular)
- Add a documents module with strict separation:
- `src/lib/documents/builders.ts`:
- maps domain records to `DocumentEnvelope`.
- `src/lib/documents/normalize.ts`:
- deterministic normalization for hashing and signing.
- `src/lib/documents/verify.ts`:
- checksum/hash generation and verification helpers.
- `src/lib/documents/render-html.ts`:
- server-rendered print HTML adapter used by preview + PDF.
- `src/lib/documents/render-pdf.ts`:
- PDF renderer pipeline from canonical print HTML.
- `src/lib/documents/types.ts`:
- shared types and enums.

### API Contracts
- `POST /api/documents/generate`
- Input:
- `kind`, `sourceId`, `audience`, optional `options`.
- Behavior:
- validates role + ownership,
- builds envelope from source data,
- computes hash and verification code,
- returns preview URL + download URL.

- `GET /api/documents/:id`
- Returns metadata and canonical envelope for authorized viewers.

- `GET /api/documents/:id/preview`
- Returns print-ready HTML using shared template zones.

- `GET /api/documents/:id/download`
- Returns PDF binary (A4 default; `?paper=letter` supported).

- `GET /api/documents/verify?code=...`
- Public verification endpoint:
- validates code/hash,
- returns minimal authenticity response without exposing sensitive fields.

### Persistence Model (Recommended)
- Add `DocumentArtifact` table:
- `id`, `kind`, `sourceType`, `sourceId`, `audience`, `referenceCode`, `hash`, `generatedById`, `createdAt`.
- `payloadSnapshot` (JSON) for immutable reconstruction and audit.
- `pdfStorageKey` (nullable) for cached PDF artifact.
- Indexes:
- `(kind, sourceType, sourceId)`,
- unique `referenceCode`,
- `(createdAt)`.

### Access Control Rules
- External documents:
- only escrow participants for that escrow/transaction.
- Internal documents:
- admin roles only (`AUDIT_READ`, `FINANCE_MANAGE`, `DISPUTE_MANAGE`, or `SUPER_ADMIN` depending on kind).
- Verification endpoint must never expose:
- raw PII fields,
- full financial breakdown beyond verification-safe summary.

### Template Safety Rules
- Amounts stored and rendered from minor units only.
- Currency hard-locked to `NGN` for MVP.
- Timestamps always include timezone context in rendered output.
- Missing optional values must render explicit placeholders ("Not provided"), never blank holes.
- Multi-page output must repeat:
- header identity strip,
- document id/reference,
- page number.

### Watermark and Institutional Controls
- Renderer must support payload flags:
- `showPatternWatermark: boolean` (default true),
- `showCenterWatermark: boolean` (default false, internal/sensitive only),
- `internalStamp: "INTERNAL_COPY" | null`.
- Watermark assets must be deterministic and non-user-editable.

### Audit and Idempotency
- Log every generation event to `AdminAuditLog` for admin-generated artifacts.
- Include:
- `action: "document.generate"`,
- `targetType`, `targetId`, `metadata.kind`, `metadata.referenceCode`.
- Support idempotent generation key:
- `actorId + kind + sourceId + audience + templateVersion`.
- If same key repeats, return existing artifact metadata instead of duplicating.

### Engineering Phasing
- Phase A:
- envelope types + builders for `PAYMENT_RECEIPT`, `ESCROW_SUMMARY`.
- preview endpoint + HTML template render.
- Phase B:
- PDF download pipeline + `DocumentArtifact` persistence + verify endpoint.
- Phase C:
- add dispute/admin variants + internal watermark/stamp modes.

### Done Criteria (Backend)
- One shared schema (`DocumentEnvelope`) used by all document variants.
- Preview and PDF use same data contract and same template zone mapping.
- Hash/reference verification works for all generated artifacts.
- RBAC and ownership checks enforced on every document endpoint.
- No document variant requires custom one-off renderer outside the shared system.

