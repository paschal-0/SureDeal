-- CreateEnum
CREATE TYPE "ProviderWebhookEventStatus" AS ENUM ('RECEIVED', 'PROCESSED', 'FAILED');

-- CreateTable
CREATE TABLE "provider_webhook_events" (
    "id" TEXT NOT NULL,
    "provider" TEXT NOT NULL,
    "dedupeKey" TEXT NOT NULL,
    "eventType" TEXT NOT NULL,
    "eventId" TEXT,
    "eventReference" TEXT,
    "payload" JSONB,
    "status" "ProviderWebhookEventStatus" NOT NULL DEFAULT 'RECEIVED',
    "lastError" TEXT,
    "receivedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "processedAt" TIMESTAMP(3),
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "provider_webhook_events_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "provider_webhook_events_dedupeKey_key" ON "provider_webhook_events"("dedupeKey");

-- CreateIndex
CREATE INDEX "provider_webhook_events_provider_eventType_idx" ON "provider_webhook_events"("provider", "eventType");

-- CreateIndex
CREATE INDEX "provider_webhook_events_status_receivedAt_idx" ON "provider_webhook_events"("status", "receivedAt");
