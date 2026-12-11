-- Milestone 7: enrollment lifecycle audit fields, task attribution and in-app reminders.
ALTER TABLE "enrollments"
  ADD COLUMN "offerAcceptedAt" TIMESTAMPTZ(6),
  ADD COLUMN "offerAcceptanceReference" VARCHAR(180),
  ADD COLUMN "depositReference" VARCHAR(180),
  ADD COLUMN "depositRecordedByMembershipId" UUID,
  ADD COLUMN "enrolledByMembershipId" UUID;

ALTER TABLE "enrollment_tasks"
  ADD COLUMN "isRequired" BOOLEAN NOT NULL DEFAULT TRUE,
  ADD COLUMN "completedByMembershipId" UUID,
  ADD COLUMN "notes" TEXT;

ALTER TABLE "enrollments"
  ADD CONSTRAINT "enrollments_institutionId_depositRecordedByMembershipId_fkey"
    FOREIGN KEY ("institutionId", "depositRecordedByMembershipId")
    REFERENCES "institution_memberships"("institutionId", "id")
    ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT "enrollments_institutionId_enrolledByMembershipId_fkey"
    FOREIGN KEY ("institutionId", "enrolledByMembershipId")
    REFERENCES "institution_memberships"("institutionId", "id")
    ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "enrollment_tasks"
  ADD CONSTRAINT "enrollment_tasks_institutionId_completedByMembershipId_fkey"
    FOREIGN KEY ("institutionId", "completedByMembershipId")
    REFERENCES "institution_memberships"("institutionId", "id")
    ON DELETE RESTRICT ON UPDATE CASCADE;

CREATE TYPE "EnrollmentReminderType" AS ENUM ('DUE_SOON', 'DUE_TODAY', 'OVERDUE');
CREATE TYPE "EnrollmentReminderStatus" AS ENUM ('PENDING', 'ACKNOWLEDGED', 'DISMISSED');

CREATE TABLE "enrollment_reminders" (
  "id" UUID NOT NULL,
  "institutionId" UUID NOT NULL,
  "enrollmentTaskId" UUID NOT NULL,
  "reminderType" "EnrollmentReminderType" NOT NULL,
  "status" "EnrollmentReminderStatus" NOT NULL DEFAULT 'PENDING',
  "remindAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "acknowledgedAt" TIMESTAMPTZ(6),
  "acknowledgedByMembershipId" UUID,
  "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMPTZ(6) NOT NULL,
  CONSTRAINT "enrollment_reminders_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "enrollment_reminders_institutionId_enrollmentTaskId_key"
  ON "enrollment_reminders"("institutionId", "enrollmentTaskId");
CREATE UNIQUE INDEX "enrollment_reminders_institutionId_id_key"
  ON "enrollment_reminders"("institutionId", "id");
CREATE INDEX "enrollment_reminders_institutionId_status_remindAt_idx"
  ON "enrollment_reminders"("institutionId", "status", "remindAt");

ALTER TABLE "enrollment_reminders"
  ADD CONSTRAINT "enrollment_reminders_institutionId_enrollmentTaskId_fkey"
    FOREIGN KEY ("institutionId", "enrollmentTaskId")
    REFERENCES "enrollment_tasks"("institutionId", "id")
    ON DELETE CASCADE ON UPDATE CASCADE,
  ADD CONSTRAINT "enrollment_reminders_institutionId_acknowledgedByMembershipId_fkey"
    FOREIGN KEY ("institutionId", "acknowledgedByMembershipId")
    REFERENCES "institution_memberships"("institutionId", "id")
    ON DELETE RESTRICT ON UPDATE CASCADE;
