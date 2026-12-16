-- Sessions captured before this change stamped wall-clock times with no
-- timezone; they were all captured in Queensland.
ALTER TABLE "WorkSession" ADD COLUMN "startAt" TIMESTAMP(3),
ADD COLUMN "endAt" TIMESTAMP(3),
ADD COLUMN "timeZone" TEXT;

UPDATE "WorkSession" SET
  "timeZone" = 'Australia/Brisbane',
  "startAt" = (("date" + "startTime") AT TIME ZONE 'Australia/Brisbane') AT TIME ZONE 'UTC',
  "endAt" = (("date" + "endTime") AT TIME ZONE 'Australia/Brisbane') AT TIME ZONE 'UTC';

ALTER TABLE "WorkSession" ALTER COLUMN "startAt" SET NOT NULL,
ALTER COLUMN "timeZone" SET NOT NULL;

-- DropIndex
DROP INDEX "WorkSession_ownerId_date_startTime_idx";

ALTER TABLE "WorkSession" DROP COLUMN "date",
DROP COLUMN "startTime",
DROP COLUMN "endTime";

-- CreateIndex
CREATE INDEX "WorkSession_ownerId_startAt_idx" ON "WorkSession"("ownerId", "startAt");
