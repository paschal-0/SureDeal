-- Dispute caseflow upgrade: structured evidence, risk scoring, timeline, and chat

CREATE TYPE "DisputeRiskLevel" AS ENUM ('LOW', 'MEDIUM', 'HIGH', 'CRITICAL');
CREATE TYPE "DisputeMessageAuthorRole" AS ENUM ('BUYER', 'SELLER', 'ADMIN', 'SYSTEM');
CREATE TYPE "DisputeEventType" AS ENUM ('OPENED', 'STATUS_CHANGED', 'EVIDENCE_UPLOADED', 'MESSAGE_POSTED', 'ESCALATED', 'RESOLVED', 'SLA_BREACH');

ALTER TABLE "disputes"
  ADD COLUMN "riskScore" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN "riskLevel" "DisputeRiskLevel" NOT NULL DEFAULT 'MEDIUM',
  ADD COLUMN "playbookKey" TEXT,
  ADD COLUMN "queueTier" TEXT NOT NULL DEFAULT 'STANDARD',
  ADD COLUMN "evidenceChecklist" JSONB,
  ADD COLUMN "evidenceScore" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN "firstResponseDueAt" TIMESTAMP(3),
  ADD COLUMN "evidenceDueAt" TIMESTAMP(3),
  ADD COLUMN "resolutionDueAt" TIMESTAMP(3),
  ADD COLUMN "lastPartyResponseAt" TIMESTAMP(3),
  ADD COLUMN "lastAdminResponseAt" TIMESTAMP(3);

ALTER TABLE "evidence"
  ADD COLUMN "evidenceType" TEXT;

CREATE TABLE "dispute_messages" (
  "id" TEXT NOT NULL,
  "disputeId" TEXT NOT NULL,
  "authorId" TEXT NOT NULL,
  "authorRole" "DisputeMessageAuthorRole" NOT NULL,
  "message" TEXT NOT NULL,
  "metadata" JSONB,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "dispute_messages_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "dispute_events" (
  "id" TEXT NOT NULL,
  "disputeId" TEXT NOT NULL,
  "actorId" TEXT,
  "eventType" "DisputeEventType" NOT NULL,
  "title" TEXT NOT NULL,
  "detail" TEXT,
  "metadata" JSONB,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "dispute_events_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "disputes_status_resolutionDueAt_idx" ON "disputes"("status", "resolutionDueAt");
CREATE INDEX "disputes_riskLevel_status_idx" ON "disputes"("riskLevel", "status");

CREATE INDEX "dispute_messages_disputeId_createdAt_idx" ON "dispute_messages"("disputeId", "createdAt");
CREATE INDEX "dispute_messages_authorId_createdAt_idx" ON "dispute_messages"("authorId", "createdAt");
CREATE INDEX "dispute_events_disputeId_createdAt_idx" ON "dispute_events"("disputeId", "createdAt");
CREATE INDEX "dispute_events_eventType_createdAt_idx" ON "dispute_events"("eventType", "createdAt");

ALTER TABLE "dispute_messages"
  ADD CONSTRAINT "dispute_messages_disputeId_fkey" FOREIGN KEY ("disputeId") REFERENCES "disputes"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  ADD CONSTRAINT "dispute_messages_authorId_fkey" FOREIGN KEY ("authorId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "dispute_events"
  ADD CONSTRAINT "dispute_events_disputeId_fkey" FOREIGN KEY ("disputeId") REFERENCES "disputes"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  ADD CONSTRAINT "dispute_events_actorId_fkey" FOREIGN KEY ("actorId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
