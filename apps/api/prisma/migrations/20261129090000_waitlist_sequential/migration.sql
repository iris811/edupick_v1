-- CreateEnum
CREATE TYPE "SeatOfferMode" AS ENUM ('SIMULTANEOUS', 'SEQUENTIAL');

-- DropIndex
DROP INDEX "WaitlistEntry_classId_status_createdAt_idx";

-- AlterTable
ALTER TABLE "Academy" ADD COLUMN     "seatOfferHours" INTEGER NOT NULL DEFAULT 6,
ADD COLUMN     "seatOfferMode" "SeatOfferMode" NOT NULL DEFAULT 'SIMULTANEOUS';

-- AlterTable
ALTER TABLE "SeatOffer" ADD COLUMN     "mode" "SeatOfferMode" NOT NULL DEFAULT 'SIMULTANEOUS',
ADD COLUMN     "stepHours" INTEGER;

-- AlterTable
ALTER TABLE "SeatOfferRecipient" ADD COLUMN     "expiresAt" TIMESTAMP(3),
ADD COLUMN     "queueOrder" INTEGER NOT NULL DEFAULT 0;

-- AlterTable
ALTER TABLE "WaitlistEntry" ADD COLUMN     "sortAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;

-- 기존 대기자는 등록 시각을 순번 기준으로(마이그레이션 시각으로 덮이지 않게)
UPDATE "WaitlistEntry" SET "sortAt" = "createdAt";

-- CreateIndex
CREATE INDEX "WaitlistEntry_classId_status_sortAt_idx" ON "WaitlistEntry"("classId", "status", "sortAt");

