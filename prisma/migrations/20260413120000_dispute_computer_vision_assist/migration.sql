-- Dispute computer-vision assist: stage evidence, per-evidence analysis, and dispute summary.

CREATE TYPE "EvidenceCaptureStage" AS ENUM ('PRE_SHIPMENT', 'HANDOFF', 'DELIVERY', 'DISPUTE');
CREATE TYPE "VisionAnalysisStatus" AS ENUM ('PENDING', 'PROCESSING', 'COMPLETED', 'FAILED');
CREATE TYPE "VisionDamageSeverity" AS ENUM ('LOW', 'MODERATE', 'SEVERE');

ALTER TABLE "evidence"
  ADD COLUMN "captureStage" "EvidenceCaptureStage" NOT NULL DEFAULT 'DISPUTE',
  ADD COLUMN "capturedAt" TIMESTAMP(3),
  ADD COLUMN "captureContext" JSONB;

CREATE TABLE "escrow_evidence" (
  "id" TEXT NOT NULL,
  "escrowId" TEXT NOT NULL,
  "uploadedById" TEXT NOT NULL,
  "fileUrl" TEXT NOT NULL,
  "fileHash" TEXT,
  "fileType" TEXT NOT NULL,
  "evidenceType" TEXT,
  "captureStage" "EvidenceCaptureStage" NOT NULL DEFAULT 'PRE_SHIPMENT',
  "capturedAt" TIMESTAMP(3),
  "captureContext" JSONB,
  "fileName" TEXT NOT NULL,
  "description" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "escrow_evidence_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "evidence_vision_analyses" (
  "id" TEXT NOT NULL,
  "evidenceId" TEXT NOT NULL,
  "status" "VisionAnalysisStatus" NOT NULL DEFAULT 'PENDING',
  "confidence" INTEGER NOT NULL DEFAULT 0,
  "parcelMatchScore" INTEGER,
  "damageScore" INTEGER,
  "tamperScore" INTEGER,
  "labelConsistencyScore" INTEGER,
  "duplicateReuseScore" INTEGER,
  "likelyChangeStage" "EvidenceCaptureStage",
  "damageSeverity" "VisionDamageSeverity",
  "summary" TEXT,
  "findings" JSONB,
  "modelVersion" TEXT,
  "error" TEXT,
  "processedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "evidence_vision_analyses_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "dispute_vision_summaries" (
  "id" TEXT NOT NULL,
  "disputeId" TEXT NOT NULL,
  "status" "VisionAnalysisStatus" NOT NULL DEFAULT 'PENDING',
  "plausibilityScore" INTEGER,
  "confidence" INTEGER NOT NULL DEFAULT 0,
  "likelyChangeStage" "EvidenceCaptureStage",
  "severity" "VisionDamageSeverity",
  "summary" TEXT,
  "keySignals" JSONB,
  "recommendation" JSONB,
  "processedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "dispute_vision_summaries_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "evidence_vision_analyses_evidenceId_key" ON "evidence_vision_analyses"("evidenceId");
CREATE UNIQUE INDEX "dispute_vision_summaries_disputeId_key" ON "dispute_vision_summaries"("disputeId");

CREATE INDEX "escrow_evidence_escrowId_captureStage_createdAt_idx" ON "escrow_evidence"("escrowId", "captureStage", "createdAt");
CREATE INDEX "escrow_evidence_uploadedById_createdAt_idx" ON "escrow_evidence"("uploadedById", "createdAt");
CREATE INDEX "evidence_vision_analyses_status_createdAt_idx" ON "evidence_vision_analyses"("status", "createdAt");
CREATE INDEX "dispute_vision_summaries_status_updatedAt_idx" ON "dispute_vision_summaries"("status", "updatedAt");

ALTER TABLE "escrow_evidence"
  ADD CONSTRAINT "escrow_evidence_escrowId_fkey" FOREIGN KEY ("escrowId") REFERENCES "escrows"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  ADD CONSTRAINT "escrow_evidence_uploadedById_fkey" FOREIGN KEY ("uploadedById") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "evidence_vision_analyses"
  ADD CONSTRAINT "evidence_vision_analyses_evidenceId_fkey" FOREIGN KEY ("evidenceId") REFERENCES "evidence"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "dispute_vision_summaries"
  ADD CONSTRAINT "dispute_vision_summaries_disputeId_fkey" FOREIGN KEY ("disputeId") REFERENCES "disputes"("id") ON DELETE CASCADE ON UPDATE CASCADE;
