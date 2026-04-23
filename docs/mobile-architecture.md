# Mobile + Web Architecture

## Repo Layout

- `web/`: Next.js app (web UI + API routes + Prisma DB access)
- `mobile/`: Expo React Native app (buyer/seller client)

## Data Path

1. Mobile calls `web` API endpoints over HTTPS.
2. `web` API routes execute business logic and Prisma queries.
3. Database remains single-source and owned by `web`.

## Environment

Mobile requires `mobile/.env`:

```bash
EXPO_PUBLIC_API_BASE_URL=http://YOUR_LOCAL_IP:3000
```

## Current Starter

- Mobile auth/session flow now active in `mobile/`:
  - secure storage (`expo-secure-store`)
  - login/logout screens
  - bootstrap/restore session
  - access token refresh and retry-on-401 API client
- Mobile auth API contract: `docs/mobile-auth-api.md`

## Step 3 Delivered

- Expo push registration flow in mobile app:
  - token acquisition
  - permission handling
  - subscription persistence
  - logout cleanup
- Deep-link listeners for direct URL opens and notification taps.
- Backend push pipeline now supports Expo device tokens in addition to web push.

## Step 4 Delivered (Buyer/Seller Mobile Shell + Feature APIs)

- Mobile tab shell implemented for user roles:
  - Dashboard
  - Escrows (list + detail stack)
  - Disputes
  - Profile
- Feature API clients added in mobile for:
  - `escrows`
  - `transactions`
  - `notifications`
- Escrow detail actions wired end-to-end:
  - fund escrow
  - mark delivered
  - confirm delivery
  - open dispute
- Core web APIs now accept mobile bearer auth as well as web session auth for:
  - `/api/escrows`
  - `/api/escrows/[id]`
  - `/api/escrows/[id]/fund`
  - `/api/escrows/[id]/dispute`
  - `/api/transactions`
  - `/api/notifications`

## Next Build Steps

1. Expand screen parity with web user flow:
   - create escrow form
   - full dispute thread/evidence upload
   - transactions/notifications detail views
2. Add mobile push UX polish:
   - in-app notification center linking
   - per-device push management controls
3. Add mobile test coverage (auth/session/push + feature smoke tests).

## Priority Execution Plan (Actionable)

### Priority 1: API auth parity for mobile bearer tokens
- Migrate user-facing API routes from session-only auth to request user resolution.
- Ensure all user modules work from mobile:
  - profile/settings
  - KYC session
  - escrow/dispute evidence download and upload
  - escrow invoice download

### Priority 2: Account and trust controls in mobile
- Add full mobile profile/settings management:
  - update name, phone, bio
  - update payout bank details
  - notification preferences toggle
  - MFA setup/enable/disable
  - password update
- Add KYC start flow with provider session deep-link open.

### Priority 3: Escrow evidence and document parity
- Add escrow stage evidence module in mobile detail view:
  - upload (image/video/pdf/text)
  - list evidence records
  - authenticated download/open
- Add escrow summary PDF download/open from mobile.

### Priority 4: Remaining parity backlog
- Auth expansion on mobile:
  - register
  - forgot/reset password
  - verify-email journey
- Add user-side document variants in mobile (receipt/dispute report exports).
- Add mobile smoke tests for escrow lifecycle and dispute/evidence flow.

## Progress Snapshot

- Completed in current implementation:
  - Priority 1 fully for user profile/KYC + dispute/escrow evidence + invoice routes.
  - Priority 2 completed in mobile profile screen.
  - Priority 3 completed in escrow detail screen.
- Remaining:
  - Priority 4 items.
