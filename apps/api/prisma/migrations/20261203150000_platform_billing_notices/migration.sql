-- 에듀픽 이용료 안내를 원장 휴대폰(알림톡, 안 되면 문자)으로: 발송 종류 PLATFORM, 체험 끝 안내·유예 마지막 날 안내 표시(2026-12-03)

-- AlterEnum
ALTER TYPE "MessageKind" ADD VALUE 'PLATFORM';

-- AlterTable
ALTER TABLE "AcademySubscription" ADD COLUMN     "trialNoticeAt" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "PlatformInvoice" ADD COLUMN     "finalNoticeAt" TIMESTAMP(3);

