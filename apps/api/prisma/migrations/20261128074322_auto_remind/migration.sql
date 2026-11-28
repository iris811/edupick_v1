-- AlterTable
ALTER TABLE "Academy" ADD COLUMN     "autoRemindDaysAfterDue" INTEGER NOT NULL DEFAULT 3,
ADD COLUMN     "autoRemindEnabled" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "autoRemindRepeat" BOOLEAN NOT NULL DEFAULT true;

-- AlterTable
ALTER TABLE "Invoice" ADD COLUMN     "autoRemindCount" INTEGER NOT NULL DEFAULT 0;
