-- Account state and security review enums
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'AccountState') THEN
    CREATE TYPE "AccountState" AS ENUM ('ACTIVE', 'SUSPENDED', 'BANNED');
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'SecurityReviewStatus') THEN
    CREATE TYPE "SecurityReviewStatus" AS ENUM ('PENDING', 'COMPLETED');
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'AdminInvitationStatus') THEN
    CREATE TYPE "AdminInvitationStatus" AS ENUM ('PENDING', 'ACCEPTED', 'REVOKED', 'EXPIRED');
  END IF;
END $$;

-- User account lifecycle fields
ALTER TABLE "users"
  ADD COLUMN IF NOT EXISTS "accountState" "AccountState" NOT NULL DEFAULT 'ACTIVE',
  ADD COLUMN IF NOT EXISTS "securityReviewStatus" "SecurityReviewStatus" NOT NULL DEFAULT 'PENDING',
  ADD COLUMN IF NOT EXISTS "securityReviewCompletedAt" TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "lastLoginAt" TIMESTAMP(3);

-- Admin invitation lifecycle
CREATE TABLE IF NOT EXISTS "admin_invitations" (
  "id" TEXT NOT NULL,
  "inviteeEmail" TEXT NOT NULL,
  "targetRole" "UserRole" NOT NULL,
  "tokenHash" TEXT NOT NULL,
  "status" "AdminInvitationStatus" NOT NULL DEFAULT 'PENDING',
  "expiresAt" TIMESTAMP(3),
  "message" TEXT,
  "invitedById" TEXT NOT NULL,
  "acceptedById" TEXT,
  "acceptedAt" TIMESTAMP(3),
  "revokedById" TEXT,
  "revokedAt" TIMESTAMP(3),
  "lastSentAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "sendCount" INTEGER NOT NULL DEFAULT 1,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "admin_invitations_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "admin_invitations_tokenHash_key" UNIQUE ("tokenHash"),
  CONSTRAINT "admin_invitations_invitedById_fkey" FOREIGN KEY ("invitedById") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "admin_invitations_acceptedById_fkey" FOREIGN KEY ("acceptedById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT "admin_invitations_revokedById_fkey" FOREIGN KEY ("revokedById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE
);

CREATE INDEX IF NOT EXISTS "admin_invitations_inviteeEmail_idx" ON "admin_invitations"("inviteeEmail");
CREATE INDEX IF NOT EXISTS "admin_invitations_status_createdAt_idx" ON "admin_invitations"("status", "createdAt");
CREATE INDEX IF NOT EXISTS "admin_invitations_targetRole_status_idx" ON "admin_invitations"("targetRole", "status");
CREATE INDEX IF NOT EXISTS "admin_invitations_expiresAt_idx" ON "admin_invitations"("expiresAt");
