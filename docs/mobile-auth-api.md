# Mobile Auth API (Step 1)

Base path: `/api/mobile/auth`

## POST `/login`

Request:

```json
{
  "email": "buyer@example.com",
  "password": "StrongPass1",
  "otp": "123456",
  "deviceName": "Samsung S23",
  "deviceId": "device-uuid"
}
```

Response `200`:

```json
{
  "message": "Mobile sign-in successful.",
  "tokenType": "Bearer",
  "accessToken": "sdm_at_...",
  "accessTokenExpiresAt": "2026-04-21T...",
  "refreshToken": "sdm_rt_...",
  "refreshTokenExpiresAt": "2026-05-21T...",
  "user": {
    "id": "cm...",
    "email": "buyer@example.com",
    "name": "Buyer",
    "role": "BUYER",
    "kycStatus": "VERIFIED"
  }
}
```

## POST `/refresh`

Request:

```json
{
  "refreshToken": "sdm_rt_...",
  "deviceName": "Samsung S23",
  "deviceId": "device-uuid"
}
```

Response `200`: same token/user shape as login.

## POST `/logout`

Use one or both:
- body `refreshToken`
- `Authorization: Bearer <accessToken>`

Request:

```json
{
  "refreshToken": "sdm_rt_..."
}
```

Response `200`:

```json
{
  "message": "Session logout processed.",
  "revoked": true
}
```

## GET `/me`

Header:

`Authorization: Bearer <accessToken>`

Response `200`:

```json
{
  "user": {
    "id": "cm...",
    "email": "buyer@example.com",
    "name": "Buyer",
    "role": "BUYER",
    "kycStatus": "VERIFIED"
  },
  "sessionId": "cm..."
}
```

