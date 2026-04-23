-- CreateTable
CREATE TABLE "mobile_auth_sessions" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "accessTokenHash" TEXT NOT NULL,
    "refreshTokenHash" TEXT NOT NULL,
    "accessExpiresAt" TIMESTAMP(3) NOT NULL,
    "refreshExpiresAt" TIMESTAMP(3) NOT NULL,
    "deviceName" TEXT,
    "deviceIdHash" TEXT,
    "userAgent" TEXT,
    "ipAddress" TEXT,
    "lastUsedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "revokedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "mobile_auth_sessions_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "mobile_auth_sessions_accessTokenHash_key" ON "mobile_auth_sessions"("accessTokenHash");

-- CreateIndex
CREATE UNIQUE INDEX "mobile_auth_sessions_refreshTokenHash_key" ON "mobile_auth_sessions"("refreshTokenHash");

-- CreateIndex
CREATE INDEX "mobile_auth_sessions_userId_revokedAt_refreshExpiresAt_idx" ON "mobile_auth_sessions"("userId", "revokedAt", "refreshExpiresAt");

-- CreateIndex
CREATE INDEX "mobile_auth_sessions_accessExpiresAt_idx" ON "mobile_auth_sessions"("accessExpiresAt");

-- AddForeignKey
ALTER TABLE "mobile_auth_sessions" ADD CONSTRAINT "mobile_auth_sessions_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;