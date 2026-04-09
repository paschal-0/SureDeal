-- CreateEnum
CREATE TYPE "EscrowInviteStatus" AS ENUM ('PENDING', 'ACCEPTED', 'CANCELLED', 'EXPIRED');

-- CreateEnum
CREATE TYPE "EscrowInitiatorRole" AS ENUM ('BUYER', 'SELLER');

-- CreateTable
CREATE TABLE "escrow_invites" (
    "id" TEXT NOT NULL,
    "initiatorId" TEXT NOT NULL,
    "initiatorRole" "EscrowInitiatorRole" NOT NULL,
    "counterpartyEmail" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "description" TEXT,
    "amount" BIGINT NOT NULL,
    "currency" TEXT NOT NULL DEFAULT 'NGN',
    "category" "EscrowCategory" NOT NULL DEFAULT 'PRODUCT',
    "inspectionPeriod" INTEGER NOT NULL DEFAULT 3,
    "deliveryDeadline" TIMESTAMP(3),
    "status" "EscrowInviteStatus" NOT NULL DEFAULT 'PENDING',
    "expiresAt" TIMESTAMP(3),
    "lastSentAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "sendCount" INTEGER NOT NULL DEFAULT 1,
    "claimedById" TEXT,
    "claimedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "escrow_invites_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "escrow_invites_counterpartyEmail_status_idx" ON "escrow_invites"("counterpartyEmail", "status");

-- CreateIndex
CREATE INDEX "escrow_invites_initiatorId_status_createdAt_idx" ON "escrow_invites"("initiatorId", "status", "createdAt");

-- CreateIndex
CREATE INDEX "escrow_invites_expiresAt_idx" ON "escrow_invites"("expiresAt");

-- AddForeignKey
ALTER TABLE "escrow_invites" ADD CONSTRAINT "escrow_invites_initiatorId_fkey" FOREIGN KEY ("initiatorId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "escrow_invites" ADD CONSTRAINT "escrow_invites_claimedById_fkey" FOREIGN KEY ("claimedById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
