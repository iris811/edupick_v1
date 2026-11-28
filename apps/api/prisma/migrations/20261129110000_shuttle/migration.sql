-- CreateEnum
CREATE TYPE "BusDirection" AS ENUM ('PICKUP', 'DROPOFF');

-- CreateEnum
CREATE TYPE "BusEventType" AS ENUM ('BOARD', 'ALIGHT', 'SKIP', 'ARRIVING', 'FINISH');

-- AlterTable
ALTER TABLE "Academy" ADD COLUMN     "shuttleNotifyAlight" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "shuttleNotifyArriving" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "shuttleNotifyBoard" BOOLEAN NOT NULL DEFAULT true;

-- AlterTable
ALTER TABLE "RosterStudent" ADD COLUMN     "shuttleToken" TEXT;

-- CreateTable
CREATE TABLE "Vehicle" (
    "id" UUID NOT NULL,
    "academyId" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "note" TEXT,
    "guideToken" TEXT NOT NULL,
    "guidePinHash" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Vehicle_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BusRoute" (
    "id" UUID NOT NULL,
    "academyId" UUID NOT NULL,
    "vehicleId" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "direction" "BusDirection" NOT NULL,
    "days" "DayOfWeek"[],
    "departTime" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "BusRoute_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BusStop" (
    "id" UUID NOT NULL,
    "routeId" UUID NOT NULL,
    "order" INTEGER NOT NULL,
    "name" TEXT NOT NULL,
    "time" TEXT,

    CONSTRAINT "BusStop_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BusRider" (
    "id" UUID NOT NULL,
    "routeId" UUID NOT NULL,
    "stopId" UUID NOT NULL,
    "studentId" UUID NOT NULL,

    CONSTRAINT "BusRider_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BusRun" (
    "id" UUID NOT NULL,
    "routeId" UUID NOT NULL,
    "date" TEXT NOT NULL,
    "startedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "finishedAt" TIMESTAMP(3),

    CONSTRAINT "BusRun_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BusEvent" (
    "id" UUID NOT NULL,
    "runId" UUID NOT NULL,
    "type" "BusEventType" NOT NULL,
    "studentId" UUID,
    "stopId" UUID,
    "at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "pushSent" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "BusEvent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PushSubscription" (
    "id" UUID NOT NULL,
    "studentId" UUID NOT NULL,
    "endpoint" TEXT NOT NULL,
    "p256dh" TEXT NOT NULL,
    "auth" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lastSuccessAt" TIMESTAMP(3),

    CONSTRAINT "PushSubscription_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Vehicle_guideToken_key" ON "Vehicle"("guideToken");

-- CreateIndex
CREATE INDEX "Vehicle_academyId_idx" ON "Vehicle"("academyId");

-- CreateIndex
CREATE INDEX "BusRoute_academyId_idx" ON "BusRoute"("academyId");

-- CreateIndex
CREATE INDEX "BusRoute_vehicleId_idx" ON "BusRoute"("vehicleId");

-- CreateIndex
CREATE INDEX "BusStop_routeId_order_idx" ON "BusStop"("routeId", "order");

-- CreateIndex
CREATE INDEX "BusRider_studentId_idx" ON "BusRider"("studentId");

-- CreateIndex
CREATE UNIQUE INDEX "BusRider_routeId_studentId_key" ON "BusRider"("routeId", "studentId");

-- CreateIndex
CREATE UNIQUE INDEX "BusRun_routeId_date_key" ON "BusRun"("routeId", "date");

-- CreateIndex
CREATE INDEX "BusEvent_runId_idx" ON "BusEvent"("runId");

-- CreateIndex
CREATE INDEX "BusEvent_studentId_at_idx" ON "BusEvent"("studentId", "at");

-- CreateIndex
CREATE UNIQUE INDEX "PushSubscription_endpoint_key" ON "PushSubscription"("endpoint");

-- CreateIndex
CREATE INDEX "PushSubscription_studentId_idx" ON "PushSubscription"("studentId");

-- CreateIndex
CREATE UNIQUE INDEX "RosterStudent_shuttleToken_key" ON "RosterStudent"("shuttleToken");

-- AddForeignKey
ALTER TABLE "Vehicle" ADD CONSTRAINT "Vehicle_academyId_fkey" FOREIGN KEY ("academyId") REFERENCES "Academy"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BusRoute" ADD CONSTRAINT "BusRoute_academyId_fkey" FOREIGN KEY ("academyId") REFERENCES "Academy"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BusRoute" ADD CONSTRAINT "BusRoute_vehicleId_fkey" FOREIGN KEY ("vehicleId") REFERENCES "Vehicle"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BusStop" ADD CONSTRAINT "BusStop_routeId_fkey" FOREIGN KEY ("routeId") REFERENCES "BusRoute"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BusRider" ADD CONSTRAINT "BusRider_routeId_fkey" FOREIGN KEY ("routeId") REFERENCES "BusRoute"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BusRider" ADD CONSTRAINT "BusRider_stopId_fkey" FOREIGN KEY ("stopId") REFERENCES "BusStop"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BusRider" ADD CONSTRAINT "BusRider_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "RosterStudent"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BusRun" ADD CONSTRAINT "BusRun_routeId_fkey" FOREIGN KEY ("routeId") REFERENCES "BusRoute"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BusEvent" ADD CONSTRAINT "BusEvent_runId_fkey" FOREIGN KEY ("runId") REFERENCES "BusRun"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BusEvent" ADD CONSTRAINT "BusEvent_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "RosterStudent"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PushSubscription" ADD CONSTRAINT "PushSubscription_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "RosterStudent"("id") ON DELETE CASCADE ON UPDATE CASCADE;

