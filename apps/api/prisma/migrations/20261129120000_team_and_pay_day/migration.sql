-- CreateEnum
CREATE TYPE "PayDayMode" AS ENUM ('FIXED', 'START_DAY');

-- CreateEnum
CREATE TYPE "AcademyRole" AS ENUM ('OWNER', 'MANAGER', 'TEACHER');

-- AlterTable
ALTER TABLE "Academy" ADD COLUMN     "autoInvoiceDaysBefore" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "autoInvoiceEnabled" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "payDay" INTEGER NOT NULL DEFAULT 10,
ADD COLUMN     "payDayMode" "PayDayMode" NOT NULL DEFAULT 'FIXED';

-- AlterTable
ALTER TABLE "RosterStudent" ADD COLUMN     "payDay" INTEGER;

-- CreateTable
CREATE TABLE "AcademyMember" (
    "id" UUID NOT NULL,
    "academyId" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "role" "AcademyRole" NOT NULL DEFAULT 'TEACHER',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AcademyMember_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AcademyInvite" (
    "id" UUID NOT NULL,
    "academyId" UUID NOT NULL,
    "code" TEXT NOT NULL,
    "role" "AcademyRole" NOT NULL DEFAULT 'TEACHER',
    "createdById" UUID NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "usedAt" TIMESTAMP(3),
    "usedById" UUID,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AcademyInvite_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "AcademyMember_userId_idx" ON "AcademyMember"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "AcademyMember_academyId_userId_key" ON "AcademyMember"("academyId", "userId");

-- CreateIndex
CREATE UNIQUE INDEX "AcademyInvite_code_key" ON "AcademyInvite"("code");

-- CreateIndex
CREATE INDEX "AcademyInvite_academyId_idx" ON "AcademyInvite"("academyId");

-- AddForeignKey
ALTER TABLE "AcademyMember" ADD CONSTRAINT "AcademyMember_academyId_fkey" FOREIGN KEY ("academyId") REFERENCES "Academy"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AcademyMember" ADD CONSTRAINT "AcademyMember_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AcademyInvite" ADD CONSTRAINT "AcademyInvite_academyId_fkey" FOREIGN KEY ("academyId") REFERENCES "Academy"("id") ON DELETE CASCADE ON UPDATE CASCADE;
