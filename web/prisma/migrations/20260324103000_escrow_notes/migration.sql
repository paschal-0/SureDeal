-- CreateTable
CREATE TABLE "escrow_notes" (
    "id" TEXT NOT NULL,
    "escrowId" TEXT NOT NULL,
    "authorId" TEXT NOT NULL,
    "content" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "escrow_notes_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "escrow_notes_escrowId_createdAt_idx" ON "escrow_notes"("escrowId", "createdAt");

-- CreateIndex
CREATE INDEX "escrow_notes_authorId_idx" ON "escrow_notes"("authorId");

-- AddForeignKey
ALTER TABLE "escrow_notes" ADD CONSTRAINT "escrow_notes_escrowId_fkey" FOREIGN KEY ("escrowId") REFERENCES "escrows"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "escrow_notes" ADD CONSTRAINT "escrow_notes_authorId_fkey" FOREIGN KEY ("authorId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
