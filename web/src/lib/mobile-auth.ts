import crypto from "crypto";
import {
  AccountState,
  type KycStatus,
  type UserRole,
} from "@prisma/client";
import { db } from "@/lib/db";
import { hasAdminRole } from "@/lib/rbac";

const DEFAULT_ACCESS_TTL_MINUTES = 15;
const DEFAULT_REFRESH_TTL_DAYS = 30;

function parsePositiveInt(value: string | undefined, fallback: number) {
  if (!value) return fallback;
  const parsed = Number.parseInt(value, 10);
  if (!Number.isFinite(parsed) || parsed <= 0) return fallback;
  return parsed;
}

function getAccessTtlMs() {
  const minutes = parsePositiveInt(
    process.env.MOBILE_AUTH_ACCESS_TTL_MINUTES,
    DEFAULT_ACCESS_TTL_MINUTES
  );
  return minutes * 60 * 1000;
}

function getRefreshTtlMs() {
  const days = parsePositiveInt(
    process.env.MOBILE_AUTH_REFRESH_TTL_DAYS,
    DEFAULT_REFRESH_TTL_DAYS
  );
  return days * 24 * 60 * 60 * 1000;
}

function hashToken(token: string) {
  return crypto.createHash("sha256").update(token).digest("hex");
}

function hashDeviceId(deviceId?: string | null) {
  if (!deviceId || deviceId.trim().length === 0) return null;
  return crypto
    .createHash("sha256")
    .update(deviceId.trim())
    .digest("hex")
    .slice(0, 64);
}

function randomToken(prefix: "sdm_at" | "sdm_rt") {
  return `${prefix}_${crypto.randomBytes(32).toString("hex")}`;
}

export interface MobileAuthUser {
  id: string;
  email: string;
  name: string | null;
  role: UserRole;
  kycStatus: KycStatus;
}

interface MobileSessionContext {
  deviceName?: string | null;
  deviceId?: string | null;
  userAgent?: string | null;
  ipAddress?: string | null;
}

interface MobileSessionTokens {
  accessToken: string;
  accessTokenExpiresAt: string;
  refreshToken: string;
  refreshTokenExpiresAt: string;
}

function normalizeUser(user: {
  id: string;
  email: string;
  name: string | null;
  role: UserRole;
  kycStatus: KycStatus;
}) {
  return {
    id: user.id,
    email: user.email,
    name: user.name,
    role: user.role,
    kycStatus: user.kycStatus,
  } satisfies MobileAuthUser;
}

function canUseMobileApp(role: UserRole) {
  return !hasAdminRole(role);
}

function requiresVerifiedEmail() {
  return process.env.ENFORCE_EMAIL_VERIFICATION === "1";
}

export async function issueMobileSession(
  userId: string,
  context: MobileSessionContext
) {
  const accessToken = randomToken("sdm_at");
  const refreshToken = randomToken("sdm_rt");
  const now = Date.now();
  const accessExpiresAt = new Date(now + getAccessTtlMs());
  const refreshExpiresAt = new Date(now + getRefreshTtlMs());

  await db.mobileAuthSession.create({
    data: {
      userId,
      accessTokenHash: hashToken(accessToken),
      refreshTokenHash: hashToken(refreshToken),
      accessExpiresAt,
      refreshExpiresAt,
      deviceName: context.deviceName || null,
      deviceIdHash: hashDeviceId(context.deviceId),
      userAgent: context.userAgent || null,
      ipAddress: context.ipAddress || null,
      lastUsedAt: new Date(),
    },
  });

  return {
    accessToken,
    accessTokenExpiresAt: accessExpiresAt.toISOString(),
    refreshToken,
    refreshTokenExpiresAt: refreshExpiresAt.toISOString(),
  } satisfies MobileSessionTokens;
}

export async function authenticateMobileAccessToken(accessToken: string) {
  if (!accessToken || accessToken.trim().length < 20) {
    return null;
  }

  const now = new Date();
  const session = await db.mobileAuthSession.findFirst({
    where: {
      accessTokenHash: hashToken(accessToken.trim()),
      revokedAt: null,
      accessExpiresAt: { gt: now },
    },
    include: {
      user: {
        select: {
          id: true,
          email: true,
          name: true,
          role: true,
          kycStatus: true,
          accountState: true,
          emailVerified: true,
        },
      },
    },
  });

  if (!session) return null;

  if (
    session.user.accountState !== AccountState.ACTIVE ||
    !canUseMobileApp(session.user.role) ||
    (requiresVerifiedEmail() && !session.user.emailVerified)
  ) {
    await db.mobileAuthSession.update({
      where: { id: session.id },
      data: { revokedAt: now },
    });
    return null;
  }

  await db.mobileAuthSession.update({
    where: { id: session.id },
    data: { lastUsedAt: now },
  });

  return {
    sessionId: session.id,
    user: normalizeUser(session.user),
  };
}

export async function refreshMobileSession(
  refreshToken: string,
  context: MobileSessionContext
) {
  if (!refreshToken || refreshToken.trim().length < 20) {
    return null;
  }

  const now = new Date();
  const existing = await db.mobileAuthSession.findFirst({
    where: {
      refreshTokenHash: hashToken(refreshToken.trim()),
      revokedAt: null,
      refreshExpiresAt: { gt: now },
    },
    include: {
      user: {
        select: {
          id: true,
          email: true,
          name: true,
          role: true,
          kycStatus: true,
          accountState: true,
          emailVerified: true,
        },
      },
    },
  });

  if (!existing) return null;

  if (
    existing.user.accountState !== AccountState.ACTIVE ||
    !canUseMobileApp(existing.user.role) ||
    (requiresVerifiedEmail() && !existing.user.emailVerified)
  ) {
    await db.mobileAuthSession.update({
      where: { id: existing.id },
      data: { revokedAt: now },
    });
    return null;
  }

  const newAccessToken = randomToken("sdm_at");
  const newRefreshToken = randomToken("sdm_rt");
  const accessExpiresAt = new Date(Date.now() + getAccessTtlMs());
  const refreshExpiresAt = new Date(Date.now() + getRefreshTtlMs());

  await db.mobileAuthSession.update({
    where: { id: existing.id },
    data: {
      accessTokenHash: hashToken(newAccessToken),
      refreshTokenHash: hashToken(newRefreshToken),
      accessExpiresAt,
      refreshExpiresAt,
      deviceName: context.deviceName || existing.deviceName,
      deviceIdHash: hashDeviceId(context.deviceId) || existing.deviceIdHash,
      userAgent: context.userAgent || existing.userAgent,
      ipAddress: context.ipAddress || existing.ipAddress,
      lastUsedAt: now,
    },
  });

  return {
    user: normalizeUser(existing.user),
    tokens: {
      accessToken: newAccessToken,
      accessTokenExpiresAt: accessExpiresAt.toISOString(),
      refreshToken: newRefreshToken,
      refreshTokenExpiresAt: refreshExpiresAt.toISOString(),
    } satisfies MobileSessionTokens,
  };
}

export async function revokeMobileSessionByRefreshToken(refreshToken: string) {
  if (!refreshToken || refreshToken.trim().length < 20) return false;
  const updated = await db.mobileAuthSession.updateMany({
    where: {
      refreshTokenHash: hashToken(refreshToken.trim()),
      revokedAt: null,
    },
    data: {
      revokedAt: new Date(),
    },
  });
  return updated.count > 0;
}

export async function revokeMobileSessionByAccessToken(accessToken: string) {
  if (!accessToken || accessToken.trim().length < 20) return false;
  const updated = await db.mobileAuthSession.updateMany({
    where: {
      accessTokenHash: hashToken(accessToken.trim()),
      revokedAt: null,
    },
    data: {
      revokedAt: new Date(),
    },
  });
  return updated.count > 0;
}

export function readBearerToken(value: string | null) {
  if (!value) return null;
  if (!value.toLowerCase().startsWith("bearer ")) return null;
  const token = value.slice(7).trim();
  if (token.length === 0) return null;
  return token;
}
