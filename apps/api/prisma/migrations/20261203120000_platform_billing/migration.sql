-- 에듀픽 이용료(학원 → 에듀픽): 구독과 월별 청구서(2026-12-03)
-- 구독은 서버가 처음 볼 때 만든다(30일 무료 체험). 기존 학원도 배포한 날부터 30일 체험이다.

-- CreateEnum
CREATE TYPE "SubscriptionStatus" AS ENUM ('TRIAL', 'ACTIVE', 'PAST_DUE', 'CANCELED');

-- CreateEnum
CREATE TYPE "PlatformInvoiceStatus" AS ENUM ('UNPAID', 'REPORTED', 'PAID', 'VOID');

-- CreateTable
CREATE TABLE "AcademySubscription" (
    "id" UUID NOT NULL,
    "academyId" UUID NOT NULL,
    "status" "SubscriptionStatus" NOT NULL DEFAULT 'TRIAL',
    "trialEndsAt" TIMESTAMP(3) NOT NULL,
    "periodStart" TIMESTAMP(3),
    "periodEnd" TIMESTAMP(3),
    "customPrice" INTEGER,
    "canceledAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "AcademySubscription_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PlatformInvoice" (
    "id" UUID NOT NULL,
    "academyId" UUID,
    "academyName" TEXT NOT NULL,
    "bizNo" TEXT,
    "plan" "AcademyPlan" NOT NULL,
    "periodStart" TIMESTAMP(3) NOT NULL,
    "periodEnd" TIMESTAMP(3) NOT NULL,
    "supplyAmount" INTEGER NOT NULL,
    "vatAmount" INTEGER NOT NULL,
    "amount" INTEGER NOT NULL,
    "status" "PlatformInvoiceStatus" NOT NULL DEFAULT 'UNPAID',
    "dueDate" TIMESTAMP(3) NOT NULL,
    "reportedAt" TIMESTAMP(3),
    "depositorName" TEXT,
    "paidAt" TIMESTAMP(3),
    "confirmedBy" TEXT,
    "taxInvoiceAt" TIMESTAMP(3),
    "overdueNotifiedAt" TIMESTAMP(3),
    "downgradedAt" TIMESTAMP(3),
    "memo" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PlatformInvoice_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "AcademySubscription_academyId_key" ON "AcademySubscription"("academyId");

-- CreateIndex
CREATE INDEX "AcademySubscription_status_idx" ON "AcademySubscription"("status");

-- CreateIndex
CREATE INDEX "PlatformInvoice_status_dueDate_idx" ON "PlatformInvoice"("status", "dueDate");

-- CreateIndex
CREATE UNIQUE INDEX "PlatformInvoice_academyId_periodStart_key" ON "PlatformInvoice"("academyId", "periodStart");

-- AddForeignKey
ALTER TABLE "AcademySubscription" ADD CONSTRAINT "AcademySubscription_academyId_fkey" FOREIGN KEY ("academyId") REFERENCES "Academy"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PlatformInvoice" ADD CONSTRAINT "PlatformInvoice_academyId_fkey" FOREIGN KEY ("academyId") REFERENCES "Academy"("id") ON DELETE SET NULL ON UPDATE CASCADE;

