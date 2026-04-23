# Redesign Plan: SureDeal Bright Trust UI

## 1) Design Mission
- Shift SureDeal from dark neobank styling to a bright, confidence-first product UI.
- Use a clean white foundation with lemon green as the main brand signal.
- Add controlled hue accents (mint, aqua, sky) for depth without visual noise.
- Keep the product finance-grade: calm, legible, and action-oriented.

## 1.1) Execution Mandate For AI Designer
- Design all 21 screens as one connected system, not isolated pages.
- Build foundations first (tokens, type, spacing, elevation), then components, then screens.
- Deliver desktop and mobile variants for every screen in one package.
- Avoid generic fintech templates; keep the UI opinionated and premium.
- Ensure admin and user surfaces share one coherent language.

## 1.2) Beauty and Craft Standard
- The UI must feel bright, modern, and premium, not plain or sterile.
- Use soft gradients, gentle shadows, and subtle pattern overlays.
- Keep strong hierarchy for financial values and transaction states.
- Use white space as a core design tool to preserve trust and readability.
- Prefer a few deliberate visual moments over heavy decorative effects.

## 2) Brand System (Use Exactly)
- Canvas base: `#F8FAF3`.
- Primary surface: `#FFFFFF`.
- Secondary surface: `#F1F6E8`.
- Elevated surface: `#E9F2DA`.
- Primary lemon: `#C8F542`.
- Primary lemon hover: `#B8E539`.
- Hue accent mint: `#61D67A`.
- Hue accent aqua: `#3ECFA5`.
- Hue accent sky: `#6AA7FF`.
- Heading text: `#0F1B13`.
- Body text: `#2C3A2F`.
- Muted/meta text: `#6F7D71`.
- Border soft: `#D8E4CF`.
- Positive: `#28B463`.
- Warning: `#F5B700`.
- Negative: `#E04F4F`.

### 2.1) Gradient and Hue Rules
- Primary CTA gradient: `#C8F542` to `#61D67A` at 135deg.
- Highlight gradients may include `#3ECFA5` or `#6AA7FF` only for hero and chart accents.
- Do not apply gradients to long-form body backgrounds.
- Keep one main glow cluster per viewport.

### 2.2) Pattern Rules
- Background pattern should be subtle: soft mesh, dot grain, or thin contour lines at 4-8% opacity.
- Never use high-contrast patterns behind body text.
- Pattern direction should support flow (top-left to bottom-right preferred).

## 3) Visual Language
- Light mode first, with high legibility and airy spacing.
- Geometry: rounded cards (20-28px), rounded inputs/buttons (14-999px based on role).
- Keep iconography minimal and consistent (1.75px stroke).
- Typography set:
- Headings: `Sora`.
- Body/UI: `Manrope`.
- Amounts/refs: `JetBrains Mono`.
- Motion:
- Hover/focus transitions: 180-240ms ease-out.
- Staggered list/card entrances: 30-45ms increments.

## 4) Core Components to Standardize
- Primary Button: lemon-to-mint gradient, dark text, soft halo.
- Secondary Button: white or pale surface, border `#D8E4CF`, dark text.
- Ghost Button: transparent, subtle hover tint.
- Destructive Button: pale red tint with strong red label.
- Success Badge/Button: pale green tint with deep green text.
- Input Field: white base, soft border, lemon focus ring.
- Select/Dropdown: same as input, with minimal chevron.
- Card: white base, soft border, optional hue top highlight.
- Stat Card: prominent value, compact label, optional trend chip.
- Table: sticky head, row separation by tonal contrast (not hard lines).
- Tabs: segmented capsule with active lemon tint.
- Progress Bar: neutral track with lemon/mint fill.
- Empty State: icon + concise copy + one primary CTA.
- Toast/Alert: semantic tones, concise action-oriented text.

## 5) Global Layout Rules
- Mobile-first width: 360-430px.
- Desktop max container: 1280px.
- Spacing scale: 8, 12, 16, 20, 24, 32.
- Keep primary CTA visible in first viewport on mobile.
- Every data-heavy screen must define loading, empty, error, and success states.

---

## 6) Screen-by-Screen Blueprint

### 1. `/` Landing
- Goal: convert visitors to sign-up/create escrow.
- Blocks: hero, trust strip, how-it-works, benefits, CTA footer.
- Hero text: "Secure Every Deal with Smart Escrow".
- Subtext: "Buyer funds are protected until delivery is confirmed."
- Primary CTA: "Start Protected Deal".
- Secondary CTA: "See How It Works".
- Trust strip: "Escrow-backed", "Dispute workflow", "Audit trail".
- Visual style: white/light cards with lemon gradient CTAs and subtle hue mesh.

### 2. `/auth/login`
- Goal: fast return sign-in.
- Blocks: logo header, compact form card, support links.
- Fields: Email, Password.
- Primary CTA: "Sign In".
- Secondary links: "Forgot password?", "Create account".
- Message states: account created, email verified, invalid credentials.

### 3. `/auth/register`
- Goal: friction-light onboarding.
- Fields: Full Name, Email, Phone (optional), Password.
- Primary CTA: "Create Account".
- Secondary link: "Already have an account? Sign in".
- Info text: "You'll verify with a 6-digit code sent to email."

### 4. `/auth/forgot-password`
- Goal: request password reset safely.
- Field: Email.
- Primary CTA: "Send Reset Link".
- Success copy: "If the account exists, reset instructions were sent."

### 5. `/auth/reset-password`
- Goal: complete reset with confidence.
- Fields: New Password, Confirm Password.
- Primary CTA: "Reset Password".
- Success CTA: "Back to Sign In".

### 6. `/auth/verify-email`
- Goal: OTP verification.
- Fields: Email, 6-digit code.
- Primary CTA: "Verify Email".
- Secondary CTA: "Resend Code".
- Error copy: "Invalid or expired verification code."
- Success path: redirect to login with success toast.

### 7. `/dashboard`
- Goal: high-level account snapshot + quick actions.
- Top cards: Active Escrows, In Dispute, Pending Actions, Total Volume.
- Middle: Recent Escrows preview.
- Side section: Quick Actions.
- Quick actions: "Create Escrow", "View Transactions", "Open Disputes".
- Emphasize bold amount typography and status chips.

### 8. `/dashboard/escrows`
- Goal: browse and filter escrows.
- Controls: status tabs, search, role filter, pagination.
- Content: card list on mobile, table on desktop.
- Columns: Title, Counterparty, Amount, Status, Updated, Actions.
- Primary CTA: "New Escrow".
- Row action: "Open".

### 9. `/dashboard/escrows/new`
- Goal: create escrow quickly and correctly.
- Sections: Deal Details, Seller, Amount and Terms, Deadlines.
- Fields: title, description, seller email, amount, category, deadline, inspection period.
- Primary CTA: "Create Escrow".
- Secondary CTA: "Save as Draft" (optional visual only).
- High-value KYC warning banner.

### 10. `/dashboard/escrows/[id]`
- Goal: single-source transaction truth.
- Blocks: deal header, status timeline, party cards, financial summary, actions, notes, dispute/evidence.
- Buyer actions: "Fund Escrow", "Confirm Delivery", "Open Dispute", "Request Refund".
- Seller action: "Mark Delivered".
- Admin action panel when role is admin.
- Show masked bank info only when authorized.

### 11. `/dashboard/escrows/[id]/dispute`
- Goal: open dispute with evidence context.
- Fields: reason, description.
- Evidence: upload guidance and file limits.
- Primary CTA: "Submit Dispute".
- Warning: "Only open disputes for unresolved delivery issues."

### 12. `/dashboard/disputes`
- Goal: user-facing dispute tracking.
- Tabs: Open, Under Review, Resolved.
- Fields: Escrow, Reason, Status, Last Update.
- CTA per row: "View Dispute/Evidence".
- Empty state: "No disputes yet."

### 13. `/dashboard/transactions`
- Goal: transparent money history.
- Filters: type, status, date range, escrowId.
- Main pattern: sticky-header table.
- Columns: Date, Type, Reference, Amount, Status, Escrow, User.
- Primary CTA: "Export CSV".
- Use semantic amount styling for debit and credit.

### 14. `/dashboard/notifications`
- Goal: quick event awareness.
- Controls: All, Unread, Type filter.
- Action: "Mark all as read".
- Item structure: icon, title, message snippet, timestamp, status dot.
- Row action: open linked screen.

### 15. `/dashboard/settings`
- Goal: account and payout setup.
- Sections: Profile, Bank Details, Notification Preferences, Security.
- Bank block: bank code + account number with verification feedback.
- Toggles: In-app, Email, SMS.
- Primary CTA: "Save Changes".
- Secondary CTA: "Cancel".
- Add section-level success toasts.

### 16. `/dashboard/admin/kyc`
- Goal: review KYC queue.
- Filters: status, search.
- Columns: User, KYC Status, Submitted, Risk Flags, Actions.
- Actions: "Approve", "Reject", "Set Pending".
- Include action confirmation modal with notes.

### 17. `/dashboard/admin/disputes`
- Goal: triage and resolve disputes efficiently.
- Metrics: open count, escalated, SLA risk.
- Filters: status, owner, search, escrow/user IDs.
- Columns: Dispute ID, Escrow, Owner, Status, Age, SLA.
- Row actions: "Assign to Me", "Update Status", "Resolve".
- Resolve options: "Resolve to Seller", "Resolve to Buyer".

### 18. `/dashboard/admin/audit`
- Goal: compliance visibility.
- Filters: action, actor, date range, target type.
- Columns: Timestamp, Actor, Action, Target, IP, Metadata.
- Row action: "View Details".
- Metadata should be readable via expandable JSON panel.

### 19. `/dashboard/admin/operations`
- Goal: run and monitor system jobs.
- Top card: Launch Readiness with GO/CONDITIONAL_GO/NO_GO badge.
- Job cards: Lifecycle Run, Reconciliation Run.
- Inputs: run limit, dispute escalation days.
- Recent logs with concise previews.
- Buttons: "Run Lifecycle", "Run Reconciliation", "Open Raw Report".

### 20. `/dashboard/admin/finance`
- Goal: handle payout/refund exceptions.
- Filters: type, status, escrowId, userId.
- Columns: Txn Ref, Escrow, User, Type, Status, Amount, Updated.
- Row actions: "Retry Payout", "Retry Refund", "Open Escrow".
- Failed rows: light red strip + clear status label.

### 21. `/escrow/payment/verify`
- Goal: clear payment verification outcome.
- States: success, pending, error.
- Success copy: "Payment confirmed. Escrow is funded."
- Pending copy: "Provider status pending. Refresh shortly."
- Error copy: concise reason + safe fallback.
- CTAs: "View Escrow", "View Transactions", "Back to Dashboard".

---

## 7) Copy Tone Rules
- Tone: calm, direct, trustworthy, finance-grade.
- Button verbs: Create, Fund, Confirm, Resolve, Retry.
- Error copy should be short, specific, and actionable.
- Show references and timestamps in monospaced structure.

## 8) Data Visualization Rules
- Charts should use white-ground readability with lemon, mint, and sky accents.
- Avoid rainbow palettes.
- Keep axes and grid lines subtle.
- Prioritize net-flow clarity over decorative styling.

## 9) Accessibility Rules
- Target WCAG AA contrast minimum.
- Provide clear focus rings for all controls.
- Never rely on color only for status; pair with labels/icons.
- Minimum touch target: 44x44.

## 10) AI Designer Deliverables
- Full desktop and mobile mockups for all 21 screens.
- Component library with variants (buttons, inputs, cards, tables, badges, modals).
- Interaction states: default, hover, focus, disabled, loading, success, error.
- Token file for color, type, spacing, radius, effects, motion.
- Prototype links for critical journeys:
- Journey 1: Register -> Verify OTP -> Login -> Dashboard.
- Journey 2: Create Escrow -> Fund -> Confirm Delivery -> Settled.
- Journey 3: Open Dispute -> Admin Resolve -> Refund/Payout outcome.

## 11) Non-Negotiable Completion Criteria
- Deliver all 21 screens together in one handoff.
- Desktop and mobile variants are required for each screen.
- Shared components must be token-driven before final polish.
- Applicable screens must include default, loading, empty, error, success states.
- No placeholders (coming soon, blank blocks, lorem ipsum) in final output.
- Admin UI quality must match user-facing UI quality.
- Final QA checklist:
- Typography scale consistency.
- Button behavior and style consistency.
- Card radius/elevation consistency.
- Color token consistency.
- Spacing/alignment consistency.
- Accessibility sanity check for body text and CTA contrast.

## 12) Delivery Format For AI Output
- One unified design file containing:
- `Foundations` page (tokens, typography, spacing, effects).
- `Components` page (all reusable primitives and states).
- `Screens - Mobile` page (all 21 screens).
- `Screens - Desktop` page (all 21 screens).
- `Prototype` page (critical user and admin journeys).
- Include short rationale notes for:
- Auth.
- User dashboard.
- Admin operations.

## 13) Gap Closure Addendum (Required)
- The following screens/components are mandatory to close uncovered product gaps.
- These items must follow the same visual language, tokens, and motion rules above.
- Treat this section as part of final handoff scope, not optional enhancements.

### 22. `/dashboard/admin/disputes/[id]` (Admin Dispute Detail Workbench)
- Goal: resolve one dispute with complete context and audit confidence.
- Layout: 3-zone workspace:
- Left: case header, SLA timer, involved parties, escrow summary.
- Center: evidence timeline, uploaded files, event history.
- Right: admin decision panel (status update, notes, resolution outcome).
- Required actions: "Assign to Me", "Request Evidence", "Escalate", "Resolve to Buyer", "Resolve to Seller".
- Safety UX: destructive decisions require confirmation modal + reason capture.
- Visual style: white workbench cards, lemon active controls, red emphasis only for irreversible actions.

### 23. `/dashboard/admin/kyc/[id]` (KYC Deep Review)
- Goal: complete full identity review beyond queue row actions.
- Blocks:
- Applicant profile and risk summary.
- Document viewer panel (front/back/selfie), zoom + metadata strip.
- Validation checklist (expiry, photo match, address, MRZ consistency).
- Decision tray (Approve, Reject, Request More Info).
- Required state labels: "Pending Review", "Needs More Info", "Approved", "Rejected".
- Decision must force rationale note on reject/request-more-info.

### 24. `/dashboard/admin/finance/[id]` (Transaction Exception Detail)
- Goal: diagnose and resolve a failed/pending payout/refund precisely.
- Blocks:
- Transaction identity (refs, provider refs, amount, timestamps).
- Escrow linkage and user/account context.
- Error trace panel (provider message, internal error category, retry count).
- Resolution actions: "Retry", "Manual Resolve", "Open Escrow", "Escalate to Operations".
- Include compliance strip for high-risk flags (sanctions/routing/account mismatch).

### 25. Global `Not Found` Screen (`not-found.tsx`)
- Goal: graceful recovery from broken or stale links.
- Copy style: calm, specific, non-technical.
- Primary CTA: "Back to Dashboard".
- Secondary CTA: "Open Escrows".
- Visual: soft illustration/pattern block + compact error reference ID.

### 26. Global Error Boundary Screen (`error.tsx`)
- Goal: safe fallback for unexpected runtime errors.
- Copy: "Something failed while loading this view."
- CTAs: "Try Again", "Back to Dashboard", optional "Contact Support".
- Include diagnostic footer line (non-sensitive correlation ID + timestamp).
- Tone must avoid panic language; keep trust-first.

### 27. Global Loading and Skeleton System (`loading.tsx` + reusable patterns)
- Goal: prevent blank states while data resolves.
- Define skeleton templates for:
- Table-heavy pages (transactions, audit, triage, finance).
- Detail workbenches (escrow detail, admin detail views).
- Form pages (open dispute, settings, create escrow).
- Motion: low-contrast shimmer only, 1.2-1.6s cycle, no aggressive pulses.

### 28. Access and Session Interrupt Screens
- Routes/components required:
- Unauthorized access (`/unauthorized` or role-guard fallback view).
- Session expired interrupt modal/banner (re-auth required).
- Permissions denied inline state for action-level restrictions.
- Required CTAs: "Sign In Again", "Return to Allowed Area".
- Use warning tone (amber) for session expiry, red only for hard denial.

### 29. Cross-Flow Outcome Patterns (Component-Level)
- Add standardized outcome components for critical admin/user actions:
- Success confirmation modal/sheet.
- Partial success warning (batch operations).
- Failure with retry guidance.
- Required for flows:
- Retry payout/refund.
- Approve/reject KYC.
- Resolve dispute.
- Run operations jobs.
- Each outcome must show: action summary, affected record count, timestamp, next best action.

### 30. Empty and No-Result States (System Pack)
- Build a reusable empty-state pack for:
- No records yet.
- No matches for current filters.
- No permission to view this dataset.
- No linked data (for example: transaction without escrow context).
- Each state must include:
- one icon/illustration token,
- one-line primary copy,
- one actionable CTA,
- optional helper text for filter reset.

## 14) Prototype Expansion (Add To Existing Journeys)
- Journey 4: Admin Dispute Triage -> Dispute Detail -> Resolve -> Audit confirmation.
- Journey 5: Admin KYC Queue -> KYC Detail -> Request More Info/Approve.
- Journey 6: Finance Exception List -> Exception Detail -> Retry -> Outcome state.
- Journey 7: Error/Not Found/Unauthorized recovery loops.

## 15) Updated Completion Criteria (Gap Closure)
- Final delivery is incomplete unless sections 22-30 are designed in desktop + mobile.
- Global `loading`, `error`, and `not-found` patterns must be present and reusable.
- Every high-risk action must have explicit success, failure, and confirmation UX states.
- Empty/no-results/permission-denied states must be defined for all data-heavy pages.

## 16) Admin Identity & Access Management Addendum (Required)
- The following screens/components are mandatory to close user-management and admin-governance gaps.
- These additions must preserve the same visual system (tokens, spacing, typography, motion, and interaction tone).
- This scope is required for operational launch because role governance is now part of runtime administration.

### 31. `/dashboard/admin/users` (User & Admin Directory)
- Goal: give authorized admins one control center to view and manage all users and all admin-tier accounts.
- Why needed: current admin modules are domain-specific (KYC/disputes/ops/finance) but there is no unified identity governance surface.
- Layout:
- Top summary strip: total users, total admin-tier users, pending invites, suspended accounts.
- Primary table/grid: Name, Email, Current Role, KYC Status, Last Active, Account State, Created Date.
- Filter rail: role, account state, KYC state, date created, search by name/email/user ID.
- Required row actions: "View Profile", "Change Role", "Suspend/Reactivate", "Remove Admin Access".
- Required tab segmentation: "All Users", "Admin Accounts", "Suspended", "Invitations".
- Permission UX: role-management actions visible only for `MANAGE_USER_ROLES` actors; others see read-only state.

### 32. `/dashboard/admin/users/[id]` (User Identity Detail & Access Control)
- Goal: inspect one user deeply and perform controlled identity/access operations.
- Why needed: role changes and enforcement actions require context, not just table-row quick actions.
- Blocks:
- Identity card (name, email, user ID, join date, verification flags).
- Account activity strip (last login, active sessions count, risk signal).
- Business context cards (escrow count, disputes, transaction volume, KYC history).
- Access control panel (current role, target role selector, privilege preview).
- Required actions: "Apply Role Change", "Suspend Account", "Reactivate Account", "Remove Admin Access".
- Safety UX: role changes must require reason note and confirmation modal before submit.

### 33. Role Change Safety System (Component Pack)
- Goal: prevent accidental privilege escalation or lockout.
- Why needed: admin role assignment is high-risk and can break governance if misapplied.
- Components required:
- Role diff modal showing `From Role` -> `To Role`.
- Permission delta list (what capabilities will be gained/lost).
- Guardrail warning for self-change attempts and last-super-tier constraints.
- Required fields: mandatory reason note, actor identity stamp, timestamp preview.
- Critical case handling:
- If request would demote final super-tier account, show hard-stop state with clear remediation guidance.

### 34. `/dashboard/admin/users/invite` (Admin Invitation Composer)
- Goal: invite a new or existing user to an admin-tier role through email.
- Why needed: role governance should support onboarding without direct DB/manual intervention.
- Form fields:
- Invitee email.
- Target role (`TRUST_ADMIN`, `OPS_ADMIN`, `SUPER_ADMIN`) based on actor permissions.
- Optional note/message.
- Optional invite expiry selector.
- UX requirements:
- Permission preview chip for selected role.
- Conflict state if invitee already has equal/higher role.
- Primary CTA: "Send Invite".
- Success state must include invite reference and "Copy Invite Link" action.

### 35. `/dashboard/admin/invitations` (Invitation Queue & Lifecycle)
- Goal: track and manage invitation lifecycle post-send.
- Why needed: invite links can expire/revoke and must be governable in-product.
- Table columns:
- Invitee email, target role, invited by, sent date, expiry date, status.
- Statuses required:
- "Pending", "Accepted", "Expired", "Revoked".
- Row actions:
- "Resend", "Revoke", "Copy Link", "View Invite Detail".
- Include filter chips for status and role to support operations at scale.

### 36. `/auth/admin-invite/accept` (Admin Invite Acceptance Flow)
- Goal: secure entry point when user opens an invite link from email.
- Why needed: invitation UX is incomplete without acceptance and validation states.
- States required:
- Valid invite + existing account (sign in and confirm role grant).
- Valid invite + new account (create account + verify email + accept role).
- Invalid/expired/revoked/already-used token states.
- Post-accept route:
- Redirect to permitted admin landing based on assigned role scope.

### 37. Account Enforcement Flows (Suspend/Reactivate/Deactivate)
- Goal: support account control operations from user management.
- Why needed: admins need non-role controls for policy and risk enforcement.
- Required modals/components:
- Suspend account confirmation (with reason, effective period).
- Reactivate account confirmation.
- Deactivate/close account (if policy allows) with irreversible warning state.
- UX tone:
- Amber for reversible enforcement.
- Red only for irreversible operations.

### 38. "Delete Role" Interpretation Pattern (Role Revocation)
- Goal: standardize how "delete role" requests behave in UI.
- Why needed: roles are enum-based; deleting a role from a user should map to demotion, not enum mutation.
- Required UX rules:
- "Remove Admin Access" action maps to target non-admin role selection (`BUYER` or `SELLER`).
- Must display impact summary before confirm.
- Must respect super-tier minimum guard constraints.

### 39. Role & Permission Matrix Drawer (Reusable Explainer)
- Goal: reduce role assignment mistakes by making permission scope transparent at decision time.
- Why needed: multi-admin-tier systems require quick capability comparison.
- Content:
- Matrix rows as permissions (`KYC_MANAGE`, `DISPUTE_MANAGE`, `FINANCE_MANAGE`, `OPERATIONS_RUN`, `AUDIT_READ`, `MANAGE_USER_ROLES`).
- Columns as roles (`TRUST_ADMIN`, `OPS_ADMIN`, `SUPER_ADMIN`, legacy `ADMIN`).
- Contextual helper copy for least-privilege recommendations.

### 40. User Management Empty/No-Access/No-Invite States
- Goal: ensure graceful handling of zero-data and restricted contexts inside IAM module.
- Packs required:
- No users returned.
- No admin accounts yet.
- No pending invitations.
- No permission to manage roles (read-only fallback).
- Required elements per state:
- concise heading,
- one-line explanation,
- one actionable CTA,
- optional helper text (for filter reset or permission request).

## 17) Prototype Expansion (IAM Journeys)
- Journey 8: Super/Admin -> Users Directory -> User Detail -> Change Role -> Confirmation -> Audit trail.
- Journey 9: Super/Admin -> Invite Admin -> Invitation Queue -> Accept Invite -> Admin landing.
- Journey 10: Admin -> Suspend/Reactivate user -> Outcome pattern -> Audit visibility.
- Journey 11: Unauthorized role-management attempt -> Permission denied state -> Safe return path.

## 18) Updated Completion Criteria (IAM Scope)
- Final delivery is incomplete unless sections 31-40 are designed in desktop + mobile.
- Role change UX must include confirmation, reason capture, and permission-delta preview.
- Invitation flow must include compose, queue, accept, and failure states (expired/revoked/used).
- User-management module must cover both normal users and admin-tier accounts in one coherent system.
- All enforcement and governance actions must have explicit success/failure/partial-result outcome states.

## 19) Role-Based Admin Dashboards Addendum (Required)
- The admin modules already exist (`kyc`, `disputes`, `finance`, `operations`, `audit`, `users`, `invitations`).
- Missing scope: role-first dashboard entry points that group duties, show KPI/action surfaces, and route each role only to allowed pages.
- This addendum adds dashboard pages and admin shell behavior only; it does not replace existing module pages.

### 41. `/dashboard/admin` (Role Router Entry)
- Goal: single admin entry point that resolves to the correct role dashboard immediately after login.
- Why needed: there is no consolidated admin root route, so admin users do not land on a role-scoped control center.
- Behavior:
- `TRUST_ADMIN` -> `/dashboard/admin/trust`
- `OPS_ADMIN` -> `/dashboard/admin/ops`
- `SUPER_ADMIN` -> `/dashboard/admin/super`
- legacy `ADMIN` -> `/dashboard/admin/super` (with "Legacy Full Access" badge in header)
- If non-admin hits route: redirect to unauthorized safe path.

### 42. `/dashboard/admin/trust` (Trust Admin Command Dashboard)
- Role duties covered: `DISPUTE_MANAGE`, `KYC_MANAGE`, global escrow/transaction read.
- Existing duty pages linked (4):
- `/dashboard/admin/kyc`
- `/dashboard/admin/kyc/[id]`
- `/dashboard/admin/disputes`
- `/dashboard/admin/disputes/[id]`
- Dashboard content:
- KPI cards: open disputes, SLA-at-risk disputes, pending KYC, KYC approved today.
- Tabs: "Dispute Queue", "KYC Queue", "High Risk".
- Primary table block: top unresolved disputes with age, owner, SLA badge.
- Secondary table block: KYC review queue with risk flags and document state.
- Drawer actions (no page navigation required for common actions):
- Assign dispute to self.
- Request more evidence.
- Approve/reject/set-pending KYC with reason capture.
- Navigation model: compact side nav (2 modules + dashboard) or tab-first shell.

### 43. `/dashboard/admin/ops` (Ops Admin Command Dashboard)
- Role duties covered: `FINANCE_MANAGE`, `OPERATIONS_RUN`, `AUDIT_READ`, `ESCROW_FORCE_ACTIONS`, `MANAGE_USER_STATE`.
- Existing duty pages linked (6):
- `/dashboard/admin/operations`
- `/dashboard/admin/finance`
- `/dashboard/admin/finance/[id]`
- `/dashboard/admin/audit`
- `/dashboard/admin/users`
- `/dashboard/admin/users/[id]` (state enforcement only)
- Dashboard content:
- KPI cards: finance exceptions open, retries successful (24h), lifecycle/reconciliation last run status, suspended accounts count.
- Tabs: "Finance Exceptions", "Jobs & Runs", "Account Enforcement", "Audit Watch".
- Primary table block: pending finance exceptions with severity and retry count.
- Secondary table block: recent operational job runs with outcome status.
- Drawer actions:
- Retry payout/refund.
- Run lifecycle/reconciliation/readiness jobs.
- Suspend/reactivate user with mandatory reason.
- Navigation model: full side nav required (many modules).

### 44. `/dashboard/admin/super` (Super Admin Governance Dashboard)
- Role duties covered: all admin permissions, including role governance and invitations.
- Existing duty pages linked (13):
- `/dashboard/admin/users`
- `/dashboard/admin/users/[id]`
- `/dashboard/admin/users/invite`
- `/dashboard/admin/invitations`
- `/dashboard/admin/invitations/[id]`
- `/dashboard/admin/kyc`
- `/dashboard/admin/kyc/[id]`
- `/dashboard/admin/disputes`
- `/dashboard/admin/disputes/[id]`
- `/dashboard/admin/finance`
- `/dashboard/admin/finance/[id]`
- `/dashboard/admin/operations`
- `/dashboard/admin/audit`
- Dashboard content:
- KPI cards: admin-tier count, pending admin invites, suspended accounts, disputes open, finance exceptions open, job health.
- Tabs: "Governance", "Invitations", "Trust Ops", "Platform Ops", "Audit Pulse".
- Governance table: latest role/state changes with actor + target + reason.
- Invitation table: pending/expired invites with resend/revoke quick actions.
- Drawer actions:
- Promote/demote role with permission-delta preview.
- Invite admin.
- Remove admin access.
- Trigger operations run.
- Navigation model: full side nav required with grouped sections (Governance, Trust, Ops, Audit).

### 45. Role-Scoped Admin Shell (Reusable Layout)
- Goal: ensure each role sees only its allowed navigation links and quick actions.
- Why needed: existing admin pages enforce API/page permissions, but shell-level IA is not yet role-scoped.
- Required shell rules:
- Build nav from permission map, not static links.
- Hide inaccessible modules entirely (not disabled ghost links).
- Show a top-level role chip and "current duty scope" subtitle.
- Include role-aware global search limited to permitted modules.

### 46. Dashboard Inline Operations Pack (Reusable Components)
- Goal: allow high-frequency actions directly from dashboard without forced page hops.
- Components required:
- Metric cards with status chips and drill-down links.
- Action drawers with confirmation, reason capture, and success/failure outcome states.
- Compact tables with row-level action menus.
- Permission-aware tabs that collapse when role lacks a module.
- This pack must be reusable across Trust/Ops/Super dashboards.

## 20) Role Duty Matrix (For Designer + Engineering)
- `TRUST_ADMIN`:
- Duty pages count: 4
- Dashboard pages count: 1 (new)
- Total operational pages: 5
- `OPS_ADMIN`:
- Duty pages count: 6
- Dashboard pages count: 1 (new)
- Total operational pages: 7
- `SUPER_ADMIN`:
- Duty pages count: 13
- Dashboard pages count: 1 (new)
- Total operational pages: 14
- legacy `ADMIN`:
- Uses `SUPER_ADMIN` dashboard and same duty page scope.

## 21) Prototype Expansion (Role Dashboards)
- Journey 12: Trust Admin login -> role router -> Trust dashboard -> inline dispute assignment -> KYC decision drawer -> audit confirmation.
- Journey 13: Ops Admin login -> role router -> Ops dashboard -> run lifecycle -> resolve finance exception -> suspend/reactivate action.
- Journey 14: Super Admin login -> role router -> Super dashboard -> change role -> invite admin -> invitation detail.
- Journey 15: Role attempts forbidden module -> role-scoped denied state -> safe return to allowed dashboard.

## 22) Updated Completion Criteria (Role Dashboard Scope)
- Final delivery is incomplete unless sections 41-46 are designed in desktop + mobile.
- Each admin role must have one dedicated dashboard and one permission-scoped navigation model.
- Dashboard cards, tables, tabs, and drawers must map directly to current backend permissions.
- Role router behavior (`/dashboard/admin`) must be explicitly designed and documented.
- Super/legacy admin governance actions must include confirmation, reason capture, and outcome states.

## 23) Unified Receipt & Print Template Addendum (Required)
- The system needs one reusable institutional-grade template for any printable or downloadable document.
- This template must support receipts, escrow summaries, transaction confirmations, dispute snapshots, and admin/export printouts without redesigning per use case.
- Output should be auto-filled by backend payloads while preserving one consistent SureDeal brand language.

### 47. Global Print Template System (Reusable)
- Goal: define a single master print framework that can be populated for many document intents.
- Required use cases (minimum):
- Payment receipt (funding, payout, refund).
- Escrow detail printout (deal terms + lifecycle state).
- Transaction confirmation slip.
- Dispute summary and resolution outcome.
- Admin governance/audit extract.
- Delivery formats:
- PDF-first layout.
- Printer-friendly A4 and US Letter variants.
- In-app print preview mode (screen) and export mode (final).

### 48. Institutional Branding and Trust Signals
- The template must feel like a top-tier financial institution output, not a generic web print page.
- Mandatory brand layer:
- SureDeal logo lockup in header.
- Soft diagonal watermark pattern with repeated "SureDeal" marks at low opacity.
- Optional large center watermark token for sensitive/internal variants.
- Metadata trust strip:
- Document ID (monospaced).
- Generation timestamp (UTC + local).
- Issued by (system/admin/user context).
- Verification status chip.
- Footer trust marks:
- compliance line (for example: "Digitally generated - no wet signature required"),
- support/contact line,
- optional legal disclaimer block.

### 49. Layout Architecture (Template Zones)
- The designer must create one modular page architecture with these zones:
- Top Header Zone:
- brand lockup, doc title, doc type badge, status chip.
- Identity Zone:
- party blocks (payer/payee, buyer/seller, actor/target) with role labels.
- Financial Summary Zone:
- amount card(s), fee breakdown, totals, currency, settlement method.
- Primary Detail Table Zone:
- structured key/value rows and line items.
- Event Timeline Zone (optional):
- key status transitions with timestamps.
- Notes & Conditions Zone:
- terms, inspection period, resolution conditions, policy notes.
- Verification Zone:
- QR placeholder + short verification URL + hash/reference text.
- Footer Zone:
- page number, generated-at, organization/legal details.

### 50. Data-Driven Variant Rules (Auto-Fill Contract)
- The template must be designed as a componentized document schema, not a fixed one-off layout.
- Required variant behavior:
- Show/hide sections by payload flags (for example, timeline optional, dispute block optional).
- Variable row density (short receipt vs long escrow detail).
- Multi-page continuation design with repeated header/footer logic.
- Long-text wrapping rules for descriptions, notes, evidence refs.
- Numeric formatting conventions:
- currency aligned right,
- reference fields monospaced,
- dates in clear finance format.
- Empty/missing-data handling:
- show neutral placeholders ("Not provided") without breaking structure.

### 51. Print Quality, Accessibility, and Security Rules
- Print quality rules:
- high-contrast text for grayscale printer compatibility,
- no critical information conveyed by color alone,
- avoid heavy backgrounds that wash out on office printers.
- Accessibility rules:
- minimum print legibility for small text blocks,
- clear hierarchy for headings, values, and metadata,
- table lines subtle but visible.
- Security rules:
- include document reference and checksum/hash placeholder.
- include anti-tamper note area ("Verify at suredeal.com/verify-doc").
- provide "Internal Copy" stamp variant for admin-only exports.

### 52. AI Designer Prompt (Use As-Is)
- Copy/paste prompt for design generation:
- "Design a unified SureDeal document template system for print and PDF export, styled like a premium financial institution. The system must use one reusable master template that can be auto-filled for multiple document types: payment receipt, escrow detail printout, transaction confirmation, dispute summary, and admin audit extract. Use SureDeal branding with elegant institutional typography, structured whitespace, and subtle trust-focused accents. Include a low-opacity SureDeal watermark pattern across pages and support an optional central watermark for sensitive variants. Build modular zones: header (logo, title, status, doc type), identity blocks (parties and roles), financial summary cards, line-item/details table, optional timeline, notes/terms, verification block (QR placeholder + verification URL + hash/ref), and compliance footer. Define robust variant logic so sections can appear/disappear based on payload without breaking layout. Must support A4 and US Letter print standards, screen preview mode, and multi-page continuation with repeated headers/footers. Ensure grayscale print legibility, strong alignment for currency and references, and no color-only meaning. Include sample variants for: funding receipt, payout receipt, escrow agreement summary, dispute resolution report, and admin governance report. Deliver desktop preview frames, print-accurate page frames, token references, and component specs for engineering handoff."

## 24) Prototype Expansion (Document Output Journeys)
- Journey 16: Escrow funded -> generate receipt -> preview -> download PDF -> print.
- Journey 17: Escrow detail page -> "Print Summary" -> multi-page template render.
- Journey 18: Dispute resolved -> resolution printout with timeline and decision notes.
- Journey 19: Admin audit export -> internal stamped document variant.

## 25) Updated Completion Criteria (Print Template Scope)
- Final delivery is incomplete unless sections 47-52 are designed and documented.
- One reusable template system must handle all listed document variants.
- Watermarking, verification block, and document reference standards are mandatory.
- A4 + US Letter print fidelity and multi-page behavior must be explicitly shown.
- Template must be ready for backend auto-fill without manual visual edits per document.
