-- CreateEnum
CREATE TYPE "JoinRequestStatus" AS ENUM ('PENDING', 'APPROVED', 'REJECTED');

-- AlterTable
ALTER TABLE "Academy" ADD COLUMN     "bizCheckedAt" TIMESTAMP(3),
ADD COLUMN     "bizNo" TEXT,
ADD COLUMN     "bizStatus" TEXT,
ADD COLUMN     "onboardingStep" INTEGER,
ADD COLUMN     "ownerTitle" TEXT,
ADD COLUMN     "verifiedAt" TIMESTAMP(3),
ADD COLUMN     "verifiedBy" TEXT;

-- AlterTable
ALTER TABLE "AcademyMember" ADD COLUMN     "title" TEXT;

-- CreateTable
CREATE TABLE "AcademyJoinRequest" (
    "id" UUID NOT NULL,
    "academyId" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "title" TEXT,
    "message" TEXT,
    "status" "JoinRequestStatus" NOT NULL DEFAULT 'PENDING',
    "role" "AcademyRole",
    "decidedBy" UUID,
    "decidedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AcademyJoinRequest_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "AcademyJoinRequest_academyId_status_idx" ON "AcademyJoinRequest"("academyId", "status");

-- CreateIndex
CREATE INDEX "AcademyJoinRequest_userId_status_idx" ON "AcademyJoinRequest"("userId", "status");

-- AddForeignKey
ALTER TABLE "AcademyJoinRequest" ADD CONSTRAINT "AcademyJoinRequest_academyId_fkey" FOREIGN KEY ("academyId") REFERENCES "Academy"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AcademyJoinRequest" ADD CONSTRAINT "AcademyJoinRequest_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- 이미 쓰고 있는 학원은 모두 확인된 학원으로 시작한다(새 학원 발송 제한은 새로 만드는 학원부터)
UPDATE "Academy" SET "verifiedAt" = NOW(), "verifiedBy" = 'migration' WHERE "verifiedAt" IS NULL;
