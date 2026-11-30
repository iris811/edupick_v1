-- 차량 알림: 웹 푸시를 못 받는 학부모에게 ‘곧 도착’ 알림톡 대신 보내기, 알림 켜기 안내 기록
ALTER TYPE "MessageKind" ADD VALUE 'SHUTTLE';
ALTER TABLE "Academy" ADD COLUMN "shuttleKakaoFallback" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "RosterStudent" ADD COLUMN "shuttleGuideSentAt" TIMESTAMP(3);
