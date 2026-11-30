-- AlterEnum
ALTER TYPE "EventType" ADD VALUE 'ILLNESS';
ALTER TYPE "EventType" ADD VALUE 'ADAPTATION';

-- AlterEnum
ALTER TYPE "WorkoutType" ADD VALUE 'OTHER_SPORT';

-- AlterTable
ALTER TABLE "events" ADD COLUMN "illnessType" TEXT,
ADD COLUMN "adaptationAfter" TEXT;
