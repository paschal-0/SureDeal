CREATE TYPE "DisputePriority" AS ENUM ('LOW', 'MEDIUM', 'HIGH', 'CRITICAL');
CREATE TYPE "DisputeEscalationLevel" AS ENUM ('NONE', 'L1', 'L2', 'LEGAL_OPS');
CREATE TYPE "DisputeReviewState" AS ENUM ('BLOCKED', 'PENDING_SECONDARY_REVIEW', 'READY_FOR_FINAL_DECISION');

ALTER TABLE "disputes"
  ADD COLUMN "priority" "DisputePriority" NOT NULL DEFAULT 'MEDIUM',
  ADD COLUMN "escalationLevel" "DisputeEscalationLevel" NOT NULL DEFAULT 'NONE',
  ADD COLUMN "escalatedById" TEXT,
  ADD COLUMN "escalatedAt" TIMESTAMP(3),
  ADD COLUMN "escalationReason" TEXT,
  ADD COLUMN "reviewState" "DisputeReviewState" NOT NULL DEFAULT 'BLOCKED',
  ADD COLUMN "reopenedCount" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN "requiresSecondaryReview" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "secondaryReviewerId" TEXT,
  ADD COLUMN "secondaryReviewDecision" TEXT,
  ADD COLUMN "secondaryReviewNote" TEXT,
  ADD COLUMN "secondaryReviewCompletedAt" TIMESTAMP(3),
  ADD COLUMN "checklistCompletedAt" TIMESTAMP(3),
  ADD COLUMN "checklistCompletion" JSONB,
  ADD COLUMN "firstAdminResponseAt" TIMESTAMP(3);

CREATE INDEX "disputes_priority_status_updatedAt_idx" ON "disputes"("priority", "status", "updatedAt");
CREATE INDEX "disputes_reviewState_status_updatedAt_idx" ON "disputes"("reviewState", "status", "updatedAt");
CREATE INDEX "disputes_escalationLevel_status_updatedAt_idx" ON "disputes"("escalationLevel", "status", "updatedAt");
CREATE INDEX "disputes_requiresSecondaryReview_reviewState_idx" ON "disputes"("requiresSecondaryReview", "reviewState");
CREATE INDEX "disputes_secondaryReviewerId_status_idx" ON "disputes"("secondaryReviewerId", "status");

ALTER TABLE "disputes"
  ADD CONSTRAINT "disputes_escalatedById_fkey"
  FOREIGN KEY ("escalatedById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE,
  ADD CONSTRAINT "disputes_secondaryReviewerId_fkey"
  FOREIGN KEY ("secondaryReviewerId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
