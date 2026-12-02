-- AlterTable
ALTER TABLE "user_profiles" ADD COLUMN "language" TEXT,
ADD COLUMN "cycleConsentDeclined" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN "notificationSettings" JSONB;
