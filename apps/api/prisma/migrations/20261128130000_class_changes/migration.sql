-- CreateEnum
CREATE TYPE "ClassChangeType" AS ENUM ('CANCEL', 'VENUE', 'TIME');

-- CreateTable
CREATE TABLE "ClassChange" (
    "id" UUID NOT NULL,
    "academyId" UUID NOT NULL,
    "classId" UUID NOT NULL,
    "date" TEXT NOT NULL,
    "type" "ClassChangeType" NOT NULL,
    "reason" TEXT NOT NULL,
    "venue" TEXT,
    "newStartTime" TEXT,
    "makeupNote" TEXT,
    "broadcastId" UUID,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ClassChange_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ClassChange_academyId_date_idx" ON "ClassChange"("academyId", "date");

-- CreateIndex
CREATE UNIQUE INDEX "ClassChange_classId_date_key" ON "ClassChange"("classId", "date");

-- AddForeignKey
ALTER TABLE "ClassChange" ADD CONSTRAINT "ClassChange_academyId_fkey" FOREIGN KEY ("academyId") REFERENCES "Academy"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ClassChange" ADD CONSTRAINT "ClassChange_classId_fkey" FOREIGN KEY ("classId") REFERENCES "Class"("id") ON DELETE CASCADE ON UPDATE CASCADE;

