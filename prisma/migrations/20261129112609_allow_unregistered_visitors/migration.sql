-- DropForeignKey
ALTER TABLE "VisitationLog" DROP CONSTRAINT "VisitationLog_patientId_fkey";

-- AlterTable
ALTER TABLE "VisitationLog" ADD COLUMN     "visitorName" TEXT;

-- AddForeignKey
ALTER TABLE "VisitationLog" ADD CONSTRAINT "VisitationLog_patientId_fkey" FOREIGN KEY ("patientId") REFERENCES "Patient"("id") ON DELETE SET NULL ON UPDATE CASCADE;
