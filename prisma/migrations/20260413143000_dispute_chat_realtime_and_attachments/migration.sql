-- Dispute realtime chat upgrades: reopen event, message attachments moderation, unread/presence state.

ALTER TYPE "DisputeEventType" ADD VALUE IF NOT EXISTS 'REOPENED';

CREATE TYPE "AttachmentModerationStatus" AS ENUM ('PENDING', 'APPROVED', 'REJECTED');

CREATE TABLE "dispute_message_attachments" (
  "id" TEXT NOT NULL,
  "disputeId" TEXT NOT NULL,
  "messageId" TEXT,
  "uploadedById" TEXT NOT NULL,
  "fileUrl" TEXT NOT NULL,
  "fileHash" TEXT,
  "fileType" TEXT NOT NULL,
  "fileName" TEXT NOT NULL,
  "fileSize" INTEGER NOT NULL,
  "moderationStatus" "AttachmentModerationStatus" NOT NULL DEFAULT 'PENDING',
  "moderationReason" TEXT,
  "moderatedById" TEXT,
  "moderatedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "dispute_message_attachments_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "dispute_participant_states" (
  "id" TEXT NOT NULL,
  "disputeId" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "unreadCount" INTEGER NOT NULL DEFAULT 0,
  "lastReadAt" TIMESTAMP(3),
  "lastSeenAt" TIMESTAMP(3),
  "typingUntil" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "dispute_participant_states_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "dispute_participant_states_disputeId_userId_key" ON "dispute_participant_states"("disputeId", "userId");

CREATE INDEX "dispute_message_attachments_disputeId_createdAt_idx" ON "dispute_message_attachments"("disputeId", "createdAt");
CREATE INDEX "dispute_message_attachments_messageId_idx" ON "dispute_message_attachments"("messageId");
CREATE INDEX "dispute_message_attachments_moderationStatus_createdAt_idx" ON "dispute_message_attachments"("moderationStatus", "createdAt");
CREATE INDEX "dispute_message_attachments_uploadedById_createdAt_idx" ON "dispute_message_attachments"("uploadedById", "createdAt");
CREATE INDEX "dispute_participant_states_disputeId_updatedAt_idx" ON "dispute_participant_states"("disputeId", "updatedAt");
CREATE INDEX "dispute_participant_states_userId_updatedAt_idx" ON "dispute_participant_states"("userId", "updatedAt");

ALTER TABLE "dispute_message_attachments"
  ADD CONSTRAINT "dispute_message_attachments_disputeId_fkey" FOREIGN KEY ("disputeId") REFERENCES "disputes"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  ADD CONSTRAINT "dispute_message_attachments_messageId_fkey" FOREIGN KEY ("messageId") REFERENCES "dispute_messages"("id") ON DELETE SET NULL ON UPDATE CASCADE,
  ADD CONSTRAINT "dispute_message_attachments_uploadedById_fkey" FOREIGN KEY ("uploadedById") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  ADD CONSTRAINT "dispute_message_attachments_moderatedById_fkey" FOREIGN KEY ("moderatedById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "dispute_participant_states"
  ADD CONSTRAINT "dispute_participant_states_disputeId_fkey" FOREIGN KEY ("disputeId") REFERENCES "disputes"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  ADD CONSTRAINT "dispute_participant_states_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
