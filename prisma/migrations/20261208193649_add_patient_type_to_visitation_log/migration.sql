-- AlterTable
ALTER TABLE "VisitationLog" ADD COLUMN     "otherPatientType" "OtherPatientType",
ADD COLUMN     "patientType" TEXT;
-- Backfill patient types from existing linked patient records
UPDATE "VisitationLog" AS v
SET
    "patientType" = p."patientType",
    "otherPatientType" = p."otherPatientType"
FROM "Patient" AS p
WHERE v."patientId" = p."id";