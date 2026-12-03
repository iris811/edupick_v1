-- 요금제(BASIC·PLUS)와 차량 알림 카톡 전환(2026-12-03)
-- 차량 알림은 웹 푸시를 그만두고 모두 카카오 알림톡으로 보낸다. 웹 푸시 구독(시험용뿐)은 지운다.

-- CreateEnum
CREATE TYPE "AcademyPlan" AS ENUM ('BASIC', 'PLUS');

-- AlterEnum
ALTER TYPE "SupportRequestCategory" ADD VALUE 'PLAN';

-- AlterTable
ALTER TABLE "Academy" ADD COLUMN "plan" "AcademyPlan" NOT NULL DEFAULT 'BASIC';
ALTER TABLE "Academy" DROP COLUMN "shuttleKakaoFallback";

-- 체험 학원과 이미 차량을 만든 학원은 PLUS로 둔다(차량 화면이 갑자기 잠기지 않게)
UPDATE "Academy" SET "plan" = 'PLUS'
WHERE "isDemo" = true OR EXISTS (SELECT 1 FROM "Vehicle" v WHERE v."academyId" = "Academy"."id");

-- AlterTable
ALTER TABLE "RosterStudent" DROP COLUMN "shuttleGuideSentAt";

-- AlterTable
ALTER TABLE "BusStop" ADD COLUMN "lat" DOUBLE PRECISION,
ADD COLUMN "lng" DOUBLE PRECISION,
ADD COLUMN "address" TEXT;

-- AlterTable
ALTER TABLE "BusRun" ADD COLUMN "notifiedKeys" TEXT[] DEFAULT ARRAY[]::TEXT[];

-- AlterTable
ALTER TABLE "BusEvent" RENAME COLUMN "pushSent" TO "notified";

-- DropTable
DROP TABLE "PushSubscription";
