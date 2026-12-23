-- AlterTable
ALTER TABLE "exercises" ADD COLUMN "isTimed" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN "perSide" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "routine_exercises" ADD COLUMN "sets" INTEGER,
ADD COLUMN "repsMin" INTEGER,
ADD COLUMN "repsMax" INTEGER,
ADD COLUMN "seconds" INTEGER,
ADD COLUMN "rir" INTEGER;

-- AlterTable
ALTER TABLE "sets" ADD COLUMN "timeSeconds" INTEGER;
