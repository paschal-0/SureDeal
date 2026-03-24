# SureDeal Delivery Milestones

## Milestone 1 - Foundation Stability (Completed)
- Goal: Ensure the app builds cleanly and auth/session typing is reliable.
- Delivered:
  - NextAuth type augmentation for user/session/JWT.
  - Auth callback typing and role guards.
  - Escrow creation route fix for `deliveryDeadline` string-to-date conversion.
  - Lint/build baseline cleaned and verified.
- Exit criteria:
  - `npm run lint` passes.
  - `npm run build` passes.

## Milestone 2 - Core User Flow Completion (Completed)
- Goal: Complete missing pages required for primary escrow flow.
- Delivered:
  - Escrow list page: `/dashboard/escrows`.
  - Dispute creation page: `/dashboard/escrows/[id]/dispute`.
  - Dispute form client flow integrated with `/api/escrows/[id]/dispute`.
  - Disputes page: `/dashboard/disputes`.
  - Settings page: `/dashboard/settings`.
  - User profile API: `/api/users/me` (`GET` + `PATCH`).
  - Login flow updated to use `next-auth` `signIn()` client API.
- Next:
  - Improve success/error UX states on action flows.

## Milestone 3 - Payout & Settlement Logic (In Progress)
- Goal: Complete financial settlement flow after buyer confirmation/dispute resolution.
- Planned:
  - Implement payout initiation and persistence (transfer reference tracking). (Completed)
  - Handle `transfer.success` and `transfer.failed` webhook events with status transitions. (Completed)
  - Add retry-safe/idempotent settlement updates. (Completed)
  - Add manual payout trigger endpoint for controlled retries. (Completed)
- Exit criteria:
  - Escrows reach `SETTLED` or retry/error state deterministically.

## Milestone 4 - Admin & Dispute Resolution (Completed)
- Goal: Enable real dispute operations for admins.
- Planned:
  - Admin dispute queue page. (Completed)
  - Resolve dispute actions (`RESOLVED_BUYER` / `RESOLVED_SELLER`) with audited transitions. (Completed)
  - Access control hardening for admin routes. (Completed)
- Exit criteria:
  - Full dispute lifecycle executable from UI.

## Milestone 5 - Test Coverage & Hardening (Completed)
- Goal: Lock correctness with automated tests and observability basics.
- Planned:
  - Unit tests for escrow state transitions and fee logic. (Completed)
  - Validation schema tests for critical inputs. (Completed)
  - Route test coverage for escrow funding, dispute creation, webhook handling, and admin dispute resolution. (Completed)
  - Structured error logging and minimal monitoring hooks. (Completed)
  - CI workflow running lint, tests, and build on push/PR. (Completed)
  - Browser E2E automation for landing/auth/auth-guards with Playwright. (Completed)
  - DB-backed authenticated E2E flows (buyer create escrow, admin resolve dispute). (Completed)
  - CI E2E job with Playwright Chromium. (Completed)
  - Local Docker/Postgres runbook and scripts for auth E2E parity with CI. (Completed)
  - Docker availability preflight checks for local auth E2E scripts. (Completed)
- Exit criteria:
  - Core flows covered by tests and passing in CI mode.

## Milestone 6 - Money Movement Correctness (In Progress)
- Goal: Make payout/refund flows provider-backed and self-healing after missed webhooks.
- Planned:
  - Replace synthetic buyer-refund completion with real provider refund initiation. (Completed)
  - Add refund success/failure handlers in webhook processing. (Completed)
  - Add reconciliation job for funding/payout/refund verification and repair. (Completed)
  - Add secured admin endpoint to run reconciliation on demand / via cron key. (Completed)
- Exit criteria:
  - Buyer-favored disputes no longer mark refund completed without provider interaction.
  - Pending payout/refund/funding records can be reconciled deterministically.

## Milestone 7 - Lifecycle Automation (Completed)
- Goal: Ensure escrow lifecycle transitions happen automatically when deadlines elapse.
- Planned:
  - Auto-expire unpaid escrows after `expiresAt`. (Completed)
  - Auto-complete delivered escrows after `inspectionPeriod` (when `autoRelease` is enabled). (Completed)
  - Add scheduler-safe, idempotent background runner with dry-run reporting. (Completed)
- Exit criteria:
  - Time-based transitions execute without manual operator action.

## Milestone 8 - Dispute Evidence Workflow (Completed)
- Goal: Support dispute evidence uploads and review in user/admin views.
- Planned:
  - File upload API + storage integration for evidence assets. (Completed)
  - Evidence list/download in escrow + admin dispute screens. (Completed)
  - Validation and limits (type/size/count) with secure access controls. (Completed)
- Exit criteria:
  - Disputes can include and display verifiable evidence artifacts.

## Milestone 9 - Auth & Trust Hardening (Completed)
- Goal: Reduce account-risk surface before launch.
- Planned:
  - Email verification workflow. (Completed)
  - Password reset flow with secure token lifecycle. (Completed)
  - Session and auth abuse protections (rate limiting/lockouts where needed). (Completed)
- Exit criteria:
  - Core account recovery and verification paths are production-ready.

## Milestone 10 - Operational Readiness (Completed)
- Goal: Prepare for resilient production operations.
- Planned:
  - Production migration discipline (replace `db push` workflow with migration pipeline). (Completed)
  - Backup/restore runbook and health alert hooks. (Completed)
  - Idempotency/rate-limit hardening on sensitive write endpoints. (Completed)
- Exit criteria:
  - Deployment and incident recovery procedures are documented and testable.

## Milestone 11 - User Communications (Completed)
- Goal: Deliver reliable transactional communications to reduce support load.
- Planned:
  - Event-driven in-app notification writes for escrow/dispute/payment transitions. (Completed)
  - Email notifications for high-signal state changes. (Completed)
  - Optional SMS notifications for critical events. (Completed)
- Exit criteria:
  - Users receive timely transaction lifecycle updates across core events.

## Milestone 12 - User Controls & Preferences (Completed)
- Goal: Give users control over communication channels and reduce unwanted contact.
- Planned:
  - Per-user notification preferences persisted in database (`in-app`, `email`, `sms`). (Completed)
  - Authenticated API for reading/updating notification preferences. (Completed)
  - Settings UI controls for communication preferences. (Completed)
- Exit criteria:
  - Notification fanout honors user preference toggles across all channels.

## Milestone 13 - KYC Risk Controls (Completed)
- Goal: Enforce high-value transaction controls and operational KYC review.
- Planned:
  - Enforce KYC verification before high-value escrow creation. (Completed)
  - Admin API + queue to review and update KYC statuses. (Completed)
  - Notify users on KYC approval/rejection outcomes. (Completed)
- Exit criteria:
  - High-value escrow creation is blocked for non-verified users and admin review flow is functional.

## Milestone 14 - Compliance Audit Trail (Completed)
- Goal: Ensure sensitive admin/system actions are traceable for operations and compliance.
- Planned:
  - Persist immutable admin/system audit events for critical actions. (Completed)
  - Expose secured API to query audit logs. (Completed)
  - Add admin audit trail screen in dashboard. (Completed)
- Exit criteria:
  - Admin actions (dispute decisions, KYC reviews, ops jobs) are inspectable with actor and timestamp context.

## Milestone 15 - Dispute SLA Automation (Completed)
- Goal: Prevent unresolved disputes from stalling by enforcing escalation SLA.
- Planned:
  - Auto-escalate stale disputes to `ESCALATED` via lifecycle automation. (Completed)
  - Notify buyer/seller when auto-escalation occurs. (Completed)
  - Allow admin override of escalation days in lifecycle run endpoint payload. (Completed)
- Exit criteria:
  - Stale disputes are escalated deterministically and visible in admin queue with communication to parties.

## Milestone 16 - Admin Dispute Workflow Controls (Completed)
- Goal: Let admins move disputes through review stages before final resolution.
- Planned:
  - Add admin API to update dispute workflow status (`UNDER_REVIEW`, `EVIDENCE_REQUESTED`, `ESCALATED`). (Completed)
  - Extend admin dispute action panel with status controls. (Completed)
  - Record audit trail and notify parties on admin status updates. (Completed)
- Exit criteria:
  - Admins can operate intermediate dispute stages without forcing immediate refund/release decisions.

## Milestone 17 - Transaction Visibility (Completed)
- Goal: Provide clear financial history views for users/admins to inspect funding, payout, and refund activity.
- Planned:
  - Add authenticated transactions API with pagination and filters. (Completed)
  - Add dashboard transactions page with summary stats and filterable ledger view. (Completed)
  - Surface transactions navigation from dashboard for faster access. (Completed)
- Exit criteria:
  - Users can review their transaction timeline, and admins can filter transaction records for operations.

## Milestone 18 - Payout Bank Verification Hardening (Completed)
- Goal: Prevent payout failures from invalid seller bank account details.
- Planned:
  - Validate profile bank payload consistency before saving (`bankCode` + `bankAccountNo` required together). (Completed)
  - Verify bank account number against provider and persist resolved account name. (Completed)
  - Align settings UX to treat account name as provider-resolved field. (Completed)
- Exit criteria:
  - Saved bank details are provider-verified and payout initiation is less likely to fail from invalid account metadata.

## Milestone 19 - Transaction Statement Export (Completed)
- Goal: Let users/admins export filtered transaction history for reconciliation and reporting.
- Planned:
  - Add date-range filtering (`from`, `to`) to transaction listing API. (Completed)
  - Add authenticated CSV export endpoint for transactions with role-aware access control. (Completed)
  - Extend transactions dashboard with date filter controls and export action. (Completed)
- Exit criteria:
  - Filtered transaction data can be downloaded as CSV without exposing unauthorized user records.

## Milestone 20 - Manual Refund Retry Controls (Completed)
- Goal: Give operations/users a deterministic way to retry buyer refunds when webhooks fail or provider status is delayed.
- Planned:
  - Add secure refund trigger API endpoint with idempotency and rate limiting. (Completed)
  - Enforce buyer/admin authorization for manual refund trigger flow. (Completed)
  - Add escrow action button to trigger refund for `RESOLVED_REFUND` escrows. (Completed)
- Exit criteria:
  - Refund retries are executable on-demand without direct DB intervention.

## Milestone 21 - Admin Operations Control Center (Completed)
- Goal: Give admins a single UI surface to execute and monitor lifecycle/reconciliation jobs.
- Planned:
  - Add admin operations dashboard page. (Completed)
  - Add manual run controls for lifecycle and reconciliation jobs (with limits/override fields). (Completed)
  - Display recent operation audit entries with summary previews. (Completed)
- Exit criteria:
  - Admin operators can run critical background jobs and inspect recent outcomes without direct API tooling.

## Milestone 22 - Finance Exceptions Console (Completed)
- Goal: Reduce money-movement support load by giving admins a focused queue for payout/refund exceptions.
- Planned:
  - Add admin finance exceptions page for pending/failed payout/refund transactions. (Completed)
  - Add retry actions from queue (`Retry Payout` / `Retry Refund`) backed by existing manual endpoints. (Completed)
  - Add cross-links/navigation for faster admin triage flow. (Completed)
- Exit criteria:
  - Admins can identify and retry unresolved payout/refund transactions without manual API calls.

## Milestone 23 - Notifications Center UI (Completed)
- Goal: Give users a dedicated inbox to review and clear operational notifications.
- Planned:
  - Add dashboard notifications page with pagination. (Completed)
  - Add mark-read controls (single and mark-all) using existing notifications API. (Completed)
  - Add dashboard navigation links to the notifications center. (Completed)
- Exit criteria:
  - Users can browse notification history and manage read state without API tooling.

## Milestone 24 - Payment Callback Verification Flow (Completed)
- Goal: Improve buyer post-checkout UX and reduce uncertainty while waiting for webhook propagation.
- Planned:
  - Add reusable funding verification helper that checks provider status and applies escrow funding transition when confirmed. (Completed)
  - Add payment callback page (`/escrow/payment/verify`) to show verification outcome and deep-link to escrow. (Completed)
  - Update funding initialization callback URL to include escrow context. (Completed)
- Exit criteria:
  - Buyers returning from Paystack receive a deterministic confirmation/pending/error experience with direct navigation back to escrow context.

## Milestone 25 - Payment Verification Access Hardening (Completed)
- Goal: Prevent unauthorized users from forcing escrow funding transitions via callback verification route.
- Planned:
  - Enforce escrow ownership check during funding verification (`actorUserId` must match escrow buyer). (Completed)
  - Enforce payment customer-email consistency with escrow buyer record before applying transition. (Completed)
  - Enforce expected escrow-context match when `escrowId` is present in callback flow. (Completed)
- Exit criteria:
  - Callback verification only applies funding when reference, buyer identity, and escrow context are all consistent.
