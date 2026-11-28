-- CreateEnum
CREATE TYPE "DiscountType" AS ENUM ('AMOUNT', 'PERCENT');

-- CreateEnum
CREATE TYPE "AttendanceStatus" AS ENUM ('PRESENT', 'LATE', 'ABSENT');

-- AlterEnum
ALTER TYPE "MessageKind" ADD VALUE 'ATTENDANCE';

-- AlterTable
ALTER TABLE "Academy" ADD COLUMN     "siblingDiscountType" "DiscountType",
ADD COLUMN     "siblingDiscountValue" INTEGER NOT NULL DEFAULT 0;

-- AlterTable
ALTER TABLE "Invoice" ADD COLUMN     "adjustmentNote" TEXT,
ADD COLUMN     "baseAmount" INTEGER,
ADD COLUMN     "discountAmount" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "lastSendError" TEXT,
ADD COLUMN     "lastSendFailedAt" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "RosterStudent" ADD COLUMN     "startDate" TIMESTAMP(3);

-- CreateTable
CREATE TABLE "Attendance" (
    "id" UUID NOT NULL,
    "academyId" UUID NOT NULL,
    "studentId" UUID NOT NULL,
    "date" TEXT NOT NULL,
    "status" "AttendanceStatus" NOT NULL,
    "notifiedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Attendance_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Attendance_academyId_date_idx" ON "Attendance"("academyId", "date");

-- CreateIndex
CREATE UNIQUE INDEX "Attendance_studentId_date_key" ON "Attendance"("studentId", "date");

-- AddForeignKey
ALTER TABLE "Attendance" ADD CONSTRAINT "Attendance_academyId_fkey" FOREIGN KEY ("academyId") REFERENCES "Academy"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Attendance" ADD CONSTRAINT "Attendance_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "RosterStudent"("id") ON DELETE CASCADE ON UPDATE CASCADE;
