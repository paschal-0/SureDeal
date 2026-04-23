# SureDeal Mobile (Expo)

This app uses the same backend/database as the Next.js app in `../web`.

Recommended Node version for Expo/RN in this setup: `>= 20.19.4`.

## Setup

1. Install dependencies:

```bash
npm run install:mobile
```

2. Create `mobile/.env` from `.env.example` and set API host:

```bash
EXPO_PUBLIC_API_BASE_URL=http://YOUR_LOCAL_IP:3000
EXPO_PUBLIC_EAS_PROJECT_ID=YOUR_EAS_PROJECT_ID
```

For Android emulator, `http://10.0.2.2:3000` points to your host machine.

3. Start the web backend:

```bash
npm run dev:web
```

4. Start mobile:

```bash
npm run dev:mobile
```

## Step 2 Delivered (Auth Foundation)

- Secure token storage via `expo-secure-store`
- Mobile auth bootstrap/restore on app launch
- Token refresh and retry-on-401 for authenticated API requests
- Login/logout UI wired to:
  - `POST /api/mobile/auth/login`
  - `POST /api/mobile/auth/refresh`
  - `POST /api/mobile/auth/logout`
  - `GET /api/mobile/auth/me`

## Step 3 Delivered (Push + Deep Links)

- Expo device push registration (`expo-notifications`, `expo-device`)
- Mobile bearer-auth push subscription save/remove via:
  - `POST /api/users/me/push-subscriptions`
  - `DELETE /api/users/me/push-subscriptions`
- Server notification dispatcher now supports both:
  - browser Web Push (VAPID)
  - Expo push tokens
- Deep-link parsing for:
  - `/dashboard`
  - `/dashboard/escrows/:id`
  - `/dashboard/disputes/:id`
  - `/notifications`
- URL and notification-tap listeners wired in app root.

## Step 4 Delivered (Buyer/Seller Mobile Shell)

- Role-scoped user shell with tabs:
  - Dashboard
  - Escrows
  - Disputes
  - Profile
- Escrow list + escrow detail flow with live actions:
  - fund
  - mark delivered
  - confirm delivery
  - open dispute
- Feature API modules added for `escrows`, `transactions`, `notifications`.

## Useful Commands

```bash
npm run typecheck
```
