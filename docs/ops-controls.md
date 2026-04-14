# SureDeal Ops Controls

## 1. Purpose
This document defines the operational controls for payout safety:
- Payout approval (maker-checker)
- Payout freeze/unfreeze
- Dead-letter replay

Use this with [operations-runbook.md](/c:/Users/LENOVO/Documents/SureDeal/docs/operations-runbook.md) for general operations.

## 2. Required Environment Variables

### Payout controls
- `PAYOUT_APPROVAL_THRESHOLD_KOBO`
  - Payouts at or above this value are queued with `AWAITING_APPROVAL`.
  - Default: `5000000` (NGN 50,000).
- `PAYOUT_MAX_RETRY_ATTEMPTS`
  - Max orchestration retries before `DEAD_LETTER`.
  - Default: `5`.
- `RECONCILIATION_FREEZE_THRESHOLD_KOBO`
  - Allowed reconciliation variance before payout freeze is activated.
  - Default: `100000` (NGN 1,000).
- `PAYOUTS_FROZEN`
  - Manual hard override.
  - `1` = force freeze, `0` = force unfreeze.
  - If unset, runtime freeze state is inferred from system control logs.
- `DATA_ENCRYPTION_KEY`
  - 32-byte key for app-level AES-256-GCM encryption of sensitive fields at rest
    (for example BVN and bank account fields).
  - Required in production.

### Transport security
- App traffic must terminate on HTTPS only (TLS 1.2+).
- `Strict-Transport-Security` is emitted in production by [`next.config.ts`](/c:/Users/LENOVO/Documents/SureDeal/next.config.ts) to enforce HTTPS on supported clients.

### Reconciliation inputs
- `RECON_PROVIDER_AVAILABLE_BALANCE_KOBO`
  - Optional provider balance input for automated mismatch checks.
  - Can also be passed per request body to reconciliation endpoint.
- `RECONCILIATION_API_KEY`
  - Optional key for cron/system-triggered reconciliation endpoint auth.

### Alerting
- `OPS_ALERT_WEBHOOK_URL`
  - Receives critical alerts (for example dead-letter and freeze triggers).

### Device push notifications
- `VAPID_SUBJECT`
  - Contact subject used for web push (for example `mailto:ops@suredeal.app`).
- `VAPID_PUBLIC_KEY`
  - Server public VAPID key used by push sender.
- `VAPID_PRIVATE_KEY`
  - Server private VAPID key used by push sender.
- `NEXT_PUBLIC_VAPID_PUBLIC_KEY`
  - Same public key exposed to browser clients for subscription registration.
- Push delivery runs only when all VAPID variables are configured and user has enabled `pushEnabled`.

### Dispute vision processing
- `DISPUTE_VISION_API_KEY`
  - Optional key for cron/system-triggered dispute vision queue processing endpoint (`/api/admin/disputes/vision/run`).

## 3. Payout Orchestration States
- `AWAITING_APPROVAL`: queued, waiting for explicit approval
- `QUEUED`: created and dispatched, pending provider confirmation
- `RETRY`: verification failed, scheduled for retry
- `DEAD_LETTER`: exhausted retries; requires manual replay
- `COMPLETED`: settled

## 4. Runbook: Approve Queued Payout
Preconditions:
- Caller has admin permission `FINANCE_MANAGE`.
- Approver must not be the same user who initiated payout (maker-checker).

Action:
1. Identify payout transaction in `AWAITING_APPROVAL`.
2. Approve:
```bash
curl -X POST "https://<host>/api/admin/payouts/<transactionId>/approve" \
  -H "content-type: application/json" \
  -H "cookie: <admin_session_cookie>" \
  -d '{"note":"Approved after finance review"}'
```
3. Confirm response includes payout update and dispatch details.
4. Confirm audit log action `admin.payout.approve`.

Failure handling:
- If approval fails due to maker-checker, assign another approver.
- If bank details are incomplete, fix seller payout details and retry.

## 5. Runbook: Freeze/Unfreeze Payout Execution

### Automatic control (recommended)
1. Run reconciliation with provider balance:
```bash
curl -X POST "https://<host>/api/admin/reconciliation/run" \
  -H "content-type: application/json" \
  -H "x-reconciliation-key: <RECONCILIATION_API_KEY>" \
  -d '{
    "limit": 100,
    "providerAvailableBalanceKobo": "123456789",
    "freezeThresholdKobo": "100000"
  }'
```
2. Inspect `summary.controls`:
   - `varianceKobo`
   - `payoutFreezeActivated`
3. If variance exceeds threshold, system writes `system.payout.freeze` and dispatches critical alert.
4. Once variance is within tolerance, rerun reconciliation to emit `system.payout.unfreeze`.

### Manual emergency override
- Freeze immediately: set `PAYOUTS_FROZEN=1`.
- Unfreeze after incident close: set `PAYOUTS_FROZEN=0` or unset to return to log-driven mode.

## 6. Runbook: Replay Dead-Letter Payout
Preconditions:
- Transaction is in `DEAD_LETTER`.
- Root cause has been addressed (provider outage, recipient issue, data mismatch).

Action:
```bash
curl -X POST "https://<host>/api/admin/payouts/<transactionId>/replay" \
  -H "content-type: application/json" \
  -H "cookie: <admin_session_cookie>"
```

Expected result:
- Transaction moves back to `PENDING` with orchestration `RETRY`.
- Queue processor/reconciliation will re-attempt provider confirmation path.
- Audit log action `admin.payout.replay` is written.

## 7. Operational Checks After Any Control Action
1. Confirm relevant audit log was written.
2. Confirm no unresolved webhook failures older than 24h.
3. Confirm pending payout queue and dead-letter counts trend down.
4. Confirm no new reconciliation variance breaches.
5. Record incident note with timestamp, actor, and outcome.

## 8. Common Failure Modes
- Approval loop: same initiator tries to approve (blocked by maker-checker).
- Silent freeze confusion: `PAYOUTS_FROZEN=1` left set after incident.
- Replay without root-cause fix: payout returns to dead-letter repeatedly.
- Reconciliation without provider balance input: no variance/freeze decision can be made.
- Push configured only on client (`NEXT_PUBLIC_VAPID_PUBLIC_KEY`) but missing server private key (`VAPID_PRIVATE_KEY`), resulting in silent push skip.

## 9. Dispute Controls (Structured Flow)
- Structured evidence checklist:
  - Evidence uploads must provide an `evidenceType` and are scored against dispute playbook requirements.
  - Dispute-level `evidenceScore` is updated continuously.
- Immutable case timeline:
  - `dispute_messages` stores participant/admin chat.
  - `dispute_events` stores append-only system/admin milestones (`OPENED`, `EVIDENCE_UPLOADED`, `STATUS_CHANGED`, `SLA_BREACH`, `RESOLVED`, etc).
- SLA automation:
  - Deadlines are stored on dispute rows (`firstResponseDueAt`, `evidenceDueAt`, `resolutionDueAt`).
  - Lifecycle runner sends SLA reminders and auto-escalates overdue disputes to `SENIOR_REVIEW`.
- Risk and playbook controls:
  - Intake risk scoring writes `riskScore`, `riskLevel`, and `queueTier`.
  - Resolver checks decision-matrix alignment; playbook overrides require explicit rationale.
- Quality loop:
  - Operations metrics now include 30-day dispute quality indicators (resolution speed, override rate, repeat disputer rate, evidence completeness).

## 10. Computer Vision (Admin-Assist) Controls
- Scope:
  - Vision results are advisory signals for admins only.
  - Vision outputs do not auto-resolve disputes or move funds.
- Data sources:
  - Escrow stage evidence (`PRE_SHIPMENT`, `HANDOFF`, `DELIVERY`) from `/api/escrows/:id/evidence`.
  - Dispute evidence (`DISPUTE`) from `/api/disputes/:id/evidence`.
- Processing path:
  - Evidence upload queues per-file vision analysis.
  - Lifecycle automation and optional manual endpoint drain pending jobs.
  - Dispute-level synthesis writes plausibility score, severity, and likely change stage.
- Manual run:
```bash
curl -X POST "https://<host>/api/admin/disputes/vision/run" \
  -H "content-type: application/json" \
  -H "x-dispute-vision-key: <DISPUTE_VISION_API_KEY>" \
  -d '{"limit": 100}'
```
- Operational check:
  - Confirm `admin.dispute.vision.run` or `system.dispute.vision.run` in audit logs.
  - Confirm dispute events include `Vision analysis updated`.

### Daily reconciliation automation
- Daily reconciliation now supports live provider-balance matching (Paystack `GET /balance`) and auto-freeze on variance breaches.
- Trigger path:
  - Recommended: scheduled call to lifecycle runner (`POST /api/admin/lifecycle/run` with `x-lifecycle-key`).
  - Lifecycle now runs guarded daily reconciliation once per UTC day by default for cron-authenticated calls.
- Optional manual override:
  - set `runDailyReconciliation: true` in lifecycle request body for admin-triggered runs.
- New optional env:
  - `RECON_PROVIDER_AVAILABLE_BALANCE_KOBO`
    - fallback balance when live provider balance cannot be fetched.
  - `RECON_BANK_AVAILABLE_BALANCE_KOBO`
    - optional bank-side available balance snapshot for second-source variance checks.

### Evidence integrity controls
- Every dispute/stage evidence upload now issues a signed receipt:
  - audit action: `evidence.receipt.issued`
  - target: `evidence_receipt`
  - metadata includes canonical payload hash + signature.
- Stricter metadata integrity checks on upload:
  - video uploads require `capturedAt`
  - future timestamps beyond clock-skew tolerance are rejected
  - captureContext shape/geo validation is enforced.
- Immutable export endpoint:
  - `GET /api/disputes/:id/evidence/export?format=json`
  - `GET /api/disputes/:id/evidence/export?format=pdf`
  - Includes hash-chained timeline and receipt references.

### Observability sweeps and alerts
- Automated observability sweep runs from lifecycle/reconciliation runners and can be triggered manually:
  - `POST /api/admin/operations/observability/run`
- Alerts are emitted (with cooldown) for:
  - failed webhook spikes
  - stuck escrow spikes
  - delayed payout spikes
  - SSE stream instability spikes
  - dispute SLA breach spikes
- New optional env thresholds:
  - `OPS_ALERT_FAILED_WEBHOOK_THRESHOLD`
  - `OPS_ALERT_STUCK_ESCROW_THRESHOLD`
  - `OPS_ALERT_DELAYED_PAYOUT_THRESHOLD`
  - `OPS_ALERT_SSE_ERROR_THRESHOLD`
  - `OPS_ALERT_SLA_BREACH_THRESHOLD`
  - `OBSERVABILITY_API_KEY` (cron/system auth for observability endpoint)

## 11. Fraud/Risk Rules Engine (Deterministic, Non-AI)
- Scope:
  - Rules execute before sensitive actions:
    - `ESCROW_CREATE`
    - `FUNDING_INIT`
    - `PAYOUT_INIT`
    - `LOGIN_ATTEMPT`
- Signal families:
  - IP/device anomalies and rapid IP churn (`1h` and `24h` windows)
  - Account age vs amount mismatch
  - Dispute frequency spikes (30d)
  - Event velocity spikes (same sensitive action in `1h`)
  - Unusual local timing for login/funding/payout
- Decision model:
  - Every rule adds deterministic points.
  - Total score maps to:
    - `ALLOW`
    - `REQUIRE_STEP_UP` (OTP + KYC refresh + liveness required)
    - `MANUAL_REVIEW_HOLD`
    - `TEMPORARY_BLOCK`
- Explainability + audit:
  - System writes `system.risk.decision` with triggered rules, points, score, and action.
  - Blocking outcomes also emit:
    - `system.risk.step_up.required`
    - `system.risk.manual_review.hold`
    - `system.risk.temporary_block`

### Risk Engine Environment Controls
- `RISK_STEP_UP_THRESHOLD`
- `RISK_MANUAL_REVIEW_THRESHOLD`
- `RISK_TEMP_BLOCK_THRESHOLD`
- `RISK_TEMP_BLOCK_RETRY_MINUTES`
- `RISK_HIGH_AMOUNT_KOBO`
- `RISK_VERY_HIGH_AMOUNT_KOBO`
- `RISK_IP_CHANGE_THRESHOLD_1H`
- `RISK_IP_CHANGE_THRESHOLD_24H`
- `RISK_EVENT_VELOCITY_LIMIT_1H`
- `RISK_DISPUTE_SPIKE_THRESHOLD_30D`
- `RISK_UNUSUAL_HOURS_START`
- `RISK_UNUSUAL_HOURS_END`
- `RISK_LOCAL_TIMEZONE`

## 12. Application Security Scanning Controls
- CI security workflow:
  - `.github/workflows/security.yml` runs on push/PR/daily schedule.
  - Enforced checks:
    - dependency CVE audit (`npm audit --omit=dev --audit-level=high`)
    - Semgrep SAST (`p/owasp-top-ten`, `p/nodejs`)
    - Gitleaks secret scanning
    - OWASP ZAP baseline DAST against a locally built app
- Code scanning workflow:
  - `.github/workflows/codeql.yml` runs GitHub CodeQL analysis for JavaScript/TypeScript.
- Local runner parity:
  - `npm run security:audit` for dependency gate.
  - Optional local Semgrep/Gitleaks/ZAP commands are documented in [`README.md`](/c:/Users/LENOVO/Documents/SureDeal/README.md).
- Secret scan false-positive policy:
  - `.gitleaks.toml` only allowlists explicit placeholder/test values.
  - Real production keys/tokens must never be committed to source control.
- DAST output handling:
  - ZAP reports (`html`, `md`, `json`) are uploaded as workflow artifacts for review and remediation tracking.
