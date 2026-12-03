-- 학부모 페이지 링크(/p/[familyToken])
ALTER TABLE "RosterStudent" ADD COLUMN "familyToken" TEXT;
CREATE UNIQUE INDEX "RosterStudent_familyToken_key" ON "RosterStudent"("familyToken");
