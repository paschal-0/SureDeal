-- AlterTable
ALTER TABLE "disputes" ADD COLUMN "assignedAdminId" TEXT;
ALTER TABLE "disputes" ADD COLUMN "assignedAt" TIMESTAMP(3);

-- CreateIndex
CREATE INDEX "disputes_assignedAdminId_idx" ON "disputes"("assignedAdminId");

-- AddForeignKey
ALTER TABLE "disputes" ADD CONSTRAINT "disputes_assignedAdminId_fkey" FOREIGN KEY ("assignedAdminId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
