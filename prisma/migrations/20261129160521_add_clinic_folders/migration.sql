-- DropForeignKey
ALTER TABLE "Document" DROP CONSTRAINT "Document_patientId_fkey";

-- AlterTable
ALTER TABLE "Document" ADD COLUMN     "archivedAt" TIMESTAMP(3),
ADD COLUMN     "folderId" INTEGER,
ADD COLUMN     "isArchived" BOOLEAN NOT NULL DEFAULT false,
ALTER COLUMN "patientId" DROP NOT NULL;

-- CreateTable
CREATE TABLE "ClinicFolder" (
    "id" SERIAL NOT NULL,
    "name" TEXT NOT NULL,
    "parentFolderId" INTEGER,
    "isArchived" BOOLEAN NOT NULL DEFAULT false,
    "archivedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ClinicFolder_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ClinicFolder_parentFolderId_idx" ON "ClinicFolder"("parentFolderId");

-- CreateIndex
CREATE INDEX "ClinicFolder_isArchived_idx" ON "ClinicFolder"("isArchived");

-- CreateIndex
CREATE INDEX "Document_patientId_idx" ON "Document"("patientId");

-- CreateIndex
CREATE INDEX "Document_folderId_idx" ON "Document"("folderId");

-- CreateIndex
CREATE INDEX "Document_isArchived_idx" ON "Document"("isArchived");

-- AddForeignKey
ALTER TABLE "ClinicFolder" ADD CONSTRAINT "ClinicFolder_parentFolderId_fkey" FOREIGN KEY ("parentFolderId") REFERENCES "ClinicFolder"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Document" ADD CONSTRAINT "Document_patientId_fkey" FOREIGN KEY ("patientId") REFERENCES "Patient"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Document" ADD CONSTRAINT "Document_folderId_fkey" FOREIGN KEY ("folderId") REFERENCES "ClinicFolder"("id") ON DELETE SET NULL ON UPDATE CASCADE;
