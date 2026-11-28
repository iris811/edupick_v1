-- DropIndex
DROP INDEX "Invoice_studentId_billingMonth_key";

-- AlterTable
ALTER TABLE "Invoice" ADD COLUMN     "chargeId" UUID,
ADD COLUMN     "chargeKey" TEXT NOT NULL DEFAULT 'TUITION',
ADD COLUMN     "title" TEXT;

-- CreateTable
CREATE TABLE "Charge" (
    "id" UUID NOT NULL,
    "academyId" UUID NOT NULL,
    "title" TEXT NOT NULL,
    "amount" INTEGER NOT NULL,
    "dueDate" TIMESTAMP(3),
    "classId" UUID,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Charge_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Charge_academyId_createdAt_idx" ON "Charge"("academyId", "createdAt");

-- CreateIndex
CREATE INDEX "Invoice_chargeId_idx" ON "Invoice"("chargeId");

-- CreateIndex
CREATE UNIQUE INDEX "Invoice_studentId_billingMonth_chargeKey_key" ON "Invoice"("studentId", "billingMonth", "chargeKey");

-- AddForeignKey
ALTER TABLE "Invoice" ADD CONSTRAINT "Invoice_chargeId_fkey" FOREIGN KEY ("chargeId") REFERENCES "Charge"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Charge" ADD CONSTRAINT "Charge_academyId_fkey" FOREIGN KEY ("academyId") REFERENCES "Academy"("id") ON DELETE CASCADE ON UPDATE CASCADE;

