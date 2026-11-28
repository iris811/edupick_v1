-- CreateEnum
CREATE TYPE "WaitlistStatus" AS ENUM ('WAITING', 'ACCEPTED', 'ENROLLED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "SeatOfferStatus" AS ENUM ('OPEN', 'FILLED', 'EXPIRED', 'CLOSED');

-- CreateEnum
CREATE TYPE "SeatOfferResponse" AS ENUM ('ACCEPT', 'DECLINE', 'LATE');

-- AlterEnum
ALTER TYPE "MessageKind" ADD VALUE 'WAITLIST';

-- CreateTable
CREATE TABLE "WaitlistEntry" (
    "id" UUID NOT NULL,
    "academyId" UUID NOT NULL,
    "classId" UUID NOT NULL,
    "childName" TEXT NOT NULL,
    "parentName" TEXT,
    "parentPhone" TEXT NOT NULL,
    "note" TEXT,
    "status" "WaitlistStatus" NOT NULL DEFAULT 'WAITING',
    "acceptedAt" TIMESTAMP(3),
    "enrolledAt" TIMESTAMP(3),
    "studentId" UUID,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "WaitlistEntry_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SeatOffer" (
    "id" UUID NOT NULL,
    "academyId" UUID NOT NULL,
    "classId" UUID NOT NULL,
    "seats" INTEGER NOT NULL,
    "remaining" INTEGER NOT NULL,
    "status" "SeatOfferStatus" NOT NULL DEFAULT 'OPEN',
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "closedAt" TIMESTAMP(3),

    CONSTRAINT "SeatOffer_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SeatOfferRecipient" (
    "id" UUID NOT NULL,
    "offerId" UUID NOT NULL,
    "entryId" UUID NOT NULL,
    "token" TEXT NOT NULL,
    "sentAt" TIMESTAMP(3),
    "sendError" TEXT,
    "respondedAt" TIMESTAMP(3),
    "response" "SeatOfferResponse",

    CONSTRAINT "SeatOfferRecipient_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "WaitlistEntry_classId_status_createdAt_idx" ON "WaitlistEntry"("classId", "status", "createdAt");

-- CreateIndex
CREATE INDEX "WaitlistEntry_academyId_status_idx" ON "WaitlistEntry"("academyId", "status");

-- CreateIndex
CREATE INDEX "SeatOffer_classId_status_idx" ON "SeatOffer"("classId", "status");

-- CreateIndex
CREATE INDEX "SeatOffer_status_expiresAt_idx" ON "SeatOffer"("status", "expiresAt");

-- CreateIndex
CREATE UNIQUE INDEX "SeatOfferRecipient_token_key" ON "SeatOfferRecipient"("token");

-- CreateIndex
CREATE UNIQUE INDEX "SeatOfferRecipient_offerId_entryId_key" ON "SeatOfferRecipient"("offerId", "entryId");

-- AddForeignKey
ALTER TABLE "WaitlistEntry" ADD CONSTRAINT "WaitlistEntry_academyId_fkey" FOREIGN KEY ("academyId") REFERENCES "Academy"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WaitlistEntry" ADD CONSTRAINT "WaitlistEntry_classId_fkey" FOREIGN KEY ("classId") REFERENCES "Class"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SeatOffer" ADD CONSTRAINT "SeatOffer_academyId_fkey" FOREIGN KEY ("academyId") REFERENCES "Academy"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SeatOffer" ADD CONSTRAINT "SeatOffer_classId_fkey" FOREIGN KEY ("classId") REFERENCES "Class"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SeatOfferRecipient" ADD CONSTRAINT "SeatOfferRecipient_offerId_fkey" FOREIGN KEY ("offerId") REFERENCES "SeatOffer"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SeatOfferRecipient" ADD CONSTRAINT "SeatOfferRecipient_entryId_fkey" FOREIGN KEY ("entryId") REFERENCES "WaitlistEntry"("id") ON DELETE CASCADE ON UPDATE CASCADE;
