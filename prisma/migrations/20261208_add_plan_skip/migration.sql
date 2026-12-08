-- AlterTable
ALTER TABLE "plans" ADD COLUMN "skippedAt" TIMESTAMP(3),
ADD COLUMN "skipReason" TEXT,
ADD COLUMN "skipNote" TEXT;
