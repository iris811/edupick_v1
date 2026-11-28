-- CreateEnum
CREATE TYPE "WaitlistSource" AS ENUM ('TEACHER', 'PUBLIC');

-- AlterTable
ALTER TABLE "Academy" ADD COLUMN     "joinCode" TEXT,
ADD COLUMN     "joinEnabled" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "joinRequireKakao" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "joinShowWaitCount" BOOLEAN NOT NULL DEFAULT true;

-- AlterTable
ALTER TABLE "Class" ADD COLUMN     "joinOpen" BOOLEAN NOT NULL DEFAULT true;

-- AlterTable
ALTER TABLE "WaitlistEntry" ADD COLUMN     "applicantKakaoId" TEXT,
ADD COLUMN     "birthYear" INTEGER,
ADD COLUMN     "consentAt" TIMESTAMP(3),
ADD COLUMN     "consentVersion" TEXT,
ADD COLUMN     "kakaoVerified" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "seenAt" TIMESTAMP(3),
ADD COLUMN     "source" "WaitlistSource" NOT NULL DEFAULT 'TEACHER',
ADD COLUMN     "statusToken" TEXT;

-- CreateIndex
CREATE UNIQUE INDEX "Academy_joinCode_key" ON "Academy"("joinCode");

-- CreateIndex
CREATE INDEX "WaitlistEntry_statusToken_idx" ON "WaitlistEntry"("statusToken");

-- CreateIndex
CREATE INDEX "WaitlistEntry_applicantKakaoId_idx" ON "WaitlistEntry"("applicantKakaoId");

