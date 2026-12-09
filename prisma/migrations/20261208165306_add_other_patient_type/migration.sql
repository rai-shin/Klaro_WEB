-- CreateEnum
CREATE TYPE "OtherPatientType" AS ENUM ('VISITOR', 'STAFF', 'FACULTY');

-- AlterTable
ALTER TABLE "Patient" ADD COLUMN     "otherPatientType" "OtherPatientType";
