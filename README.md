# SureDeal Monorepo

This repository has two apps:

- `web/` - Next.js app (frontend + backend API + Prisma DB access)
- `mobile/` - React Native (Expo) app for buyer/seller flows

## Install

```bash
npm run install:web
npm run install:mobile
```

## Run

```bash
npm run dev:web
npm run dev:mobile
# optional in one terminal
npm run dev:all
```

## Architecture Notes

- The web app is still the only backend and DB owner.
- Mobile talks to the same backend exposed by `web` (`/api/*`).
- Database access stays only in `web` (Prisma).
- Mobile uses `EXPO_PUBLIC_API_BASE_URL` to point to your web backend.

## Mobile API Base URL

Create `mobile/.env`:

```bash
EXPO_PUBLIC_API_BASE_URL=http://YOUR_LOCAL_IP:3000
```

For Android emulator use `http://10.0.2.2:3000`.

Recommended Node version for mobile/Expo toolchain: `>= 20.19.4`.

See detailed notes in `docs/mobile-architecture.md`.
