-- AlterTable
ALTER TABLE "Patient" ADD COLUMN     "patientType" TEXT NOT NULL DEFAULT 'Student',
ALTER COLUMN "studentId" DROP NOT NULL;
