-- Admin oversight workflows: payout multi-approvals, reconciliation review queue,
-- deterministic risk review inbox, and incident workflow state.

CREATE TYPE "ReconciliationIssueType" AS ENUM ('PROVIDER_VARIANCE', 'BANK_VARIANCE', 'QUEUE_ERRORS', 'LEDGER_MISMATCH');
CREATE TYPE "ReconciliationIssueStatus" AS ENUM ('OPEN', 'ACKNOWLEDGED', 'HOLD', 'APPROVED', 'RESOLVED');
CREATE TYPE "RiskReviewCaseStatus" AS ENUM ('OPEN', 'ACKNOWLEDGED', 'STEP_UP_REQUIRED', 'TEMP_BLOCKED', 'APPROVED', 'REJECTED');
CREATE TYPE "OpsIncidentSeverity" AS ENUM ('WARNING', 'CRITICAL');
CREATE TYPE "OpsIncidentStatus" AS ENUM ('OPEN', 'ACKNOWLEDGED', 'ASSIGNED', 'ESCALATED', 'RESOLVED');

CREATE TABLE "reconciliation_review_items" (
  "id" TEXT NOT NULL,
  "fingerprint" TEXT NOT NULL,
  "issueType" "ReconciliationIssueType" NOT NULL,
  "status" "ReconciliationIssueStatus" NOT NULL DEFAULT 'OPEN',
  "title" TEXT NOT NULL,
  "detail" TEXT NOT NULL,
  "amountKobo" BIGINT,
  "holdRecommended" BOOLEAN NOT NULL DEFAULT false,
  "context" JSONB,
  "assignedAdminId" TEXT,
  "acknowledgedAt" TIMESTAMP(3),
  "acknowledgedBy" TEXT,
  "approvedAt" TIMESTAMP(3),
  "approvedBy" TEXT,
  "resolvedAt" TIMESTAMP(3),
  "resolvedBy" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "reconciliation_review_items_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "reconciliation_review_items_fingerprint_key" ON "reconciliation_review_items"("fingerprint");
CREATE INDEX "reconciliation_review_items_status_createdAt_idx" ON "reconciliation_review_items"("status", "createdAt");
CREATE INDEX "reconciliation_review_items_issueType_status_idx" ON "reconciliation_review_items"("issueType", "status");
CREATE INDEX "reconciliation_review_items_assignedAdminId_status_idx" ON "reconciliation_review_items"("assignedAdminId", "status");

ALTER TABLE "reconciliation_review_items"
  ADD CONSTRAINT "reconciliation_review_items_assignedAdminId_fkey"
  FOREIGN KEY ("assignedAdminId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

CREATE TABLE "payout_approvals" (
  "id" TEXT NOT NULL,
  "transactionId" TEXT NOT NULL,
  "approverId" TEXT NOT NULL,
  "note" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "payout_approvals_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "payout_approvals_transactionId_approverId_key" ON "payout_approvals"("transactionId", "approverId");
CREATE INDEX "payout_approvals_transactionId_createdAt_idx" ON "payout_approvals"("transactionId", "createdAt");
CREATE INDEX "payout_approvals_approverId_createdAt_idx" ON "payout_approvals"("approverId", "createdAt");

ALTER TABLE "payout_approvals"
  ADD CONSTRAINT "payout_approvals_transactionId_fkey"
  FOREIGN KEY ("transactionId") REFERENCES "transactions"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  ADD CONSTRAINT "payout_approvals_approverId_fkey"
  FOREIGN KEY ("approverId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "risk_review_cases" (
  "id" TEXT NOT NULL,
  "subjectUserId" TEXT NOT NULL,
  "actorId" TEXT NOT NULL,
  "event" TEXT NOT NULL,
  "action" TEXT NOT NULL,
  "score" INTEGER NOT NULL,
  "summary" TEXT NOT NULL,
  "triggeredRules" JSONB,
  "source" TEXT,
  "resourceId" TEXT,
  "ipAddress" TEXT,
  "userAgent" TEXT,
  "status" "RiskReviewCaseStatus" NOT NULL DEFAULT 'OPEN',
  "acknowledgedById" TEXT,
  "acknowledgedAt" TIMESTAMP(3),
  "resolutionNote" TEXT,
  "resolvedById" TEXT,
  "resolvedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "risk_review_cases_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "risk_review_cases_status_createdAt_idx" ON "risk_review_cases"("status", "createdAt");
CREATE INDEX "risk_review_cases_subjectUserId_status_idx" ON "risk_review_cases"("subjectUserId", "status");
CREATE INDEX "risk_review_cases_resourceId_status_idx" ON "risk_review_cases"("resourceId", "status");

ALTER TABLE "risk_review_cases"
  ADD CONSTRAINT "risk_review_cases_acknowledgedById_fkey"
  FOREIGN KEY ("acknowledgedById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE,
  ADD CONSTRAINT "risk_review_cases_resolvedById_fkey"
  FOREIGN KEY ("resolvedById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

CREATE TABLE "ops_incidents" (
  "id" TEXT NOT NULL,
  "alertKey" TEXT NOT NULL,
  "severity" "OpsIncidentSeverity" NOT NULL,
  "status" "OpsIncidentStatus" NOT NULL DEFAULT 'OPEN',
  "title" TEXT NOT NULL,
  "message" TEXT NOT NULL,
  "source" TEXT,
  "context" JSONB,
  "occurrenceCount" INTEGER NOT NULL DEFAULT 1,
  "firstSeenAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "lastSeenAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "assignedToId" TEXT,
  "acknowledgedById" TEXT,
  "acknowledgedAt" TIMESTAMP(3),
  "escalatedById" TEXT,
  "escalatedAt" TIMESTAMP(3),
  "resolvedById" TEXT,
  "resolvedAt" TIMESTAMP(3),
  "resolutionNote" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "ops_incidents_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "ops_incidents_alertKey_key" ON "ops_incidents"("alertKey");
CREATE INDEX "ops_incidents_status_severity_updatedAt_idx" ON "ops_incidents"("status", "severity", "updatedAt");
CREATE INDEX "ops_incidents_assignedToId_status_idx" ON "ops_incidents"("assignedToId", "status");

ALTER TABLE "ops_incidents"
  ADD CONSTRAINT "ops_incidents_assignedToId_fkey"
  FOREIGN KEY ("assignedToId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE,
  ADD CONSTRAINT "ops_incidents_acknowledgedById_fkey"
  FOREIGN KEY ("acknowledgedById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE,
  ADD CONSTRAINT "ops_incidents_escalatedById_fkey"
  FOREIGN KEY ("escalatedById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE,
  ADD CONSTRAINT "ops_incidents_resolvedById_fkey"
  FOREIGN KEY ("resolvedById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
