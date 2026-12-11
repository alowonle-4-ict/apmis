CREATE TYPE "DocumentKind" AS ENUM ('PROPOSAL', 'CHAPTER', 'FULL_REPORT', 'OTHER');
CREATE TYPE "DocumentVersionStatus" AS ENUM ('SUBMITTED', 'CHANGES_REQUESTED', 'APPROVED');

CREATE TABLE "ProjectDocument" (
  "id" UUID NOT NULL,
  "institutionId" UUID NOT NULL,
  "projectId" UUID NOT NULL,
  "kind" "DocumentKind" NOT NULL,
  "title" VARCHAR(200) NOT NULL,
  "createdByUserId" UUID NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "ProjectDocument_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "ProjectDocumentVersion" (
  "id" UUID NOT NULL,
  "institutionId" UUID NOT NULL,
  "documentId" UUID NOT NULL,
  "versionNumber" INTEGER NOT NULL,
  "storageKey" VARCHAR(300) NOT NULL,
  "fileName" VARCHAR(255) NOT NULL,
  "contentType" VARCHAR(120) NOT NULL,
  "sizeBytes" INTEGER NOT NULL,
  "sha256" CHAR(64) NOT NULL,
  "note" VARCHAR(2000),
  "status" "DocumentVersionStatus" NOT NULL DEFAULT 'SUBMITTED',
  "uploadedByUserId" UUID NOT NULL,
  "reviewedByUserId" UUID,
  "reviewNote" VARCHAR(4000),
  "reviewedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "ProjectDocumentVersion_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "ProjectDocumentVersion_versionNumber_positive" CHECK ("versionNumber" > 0),
  CONSTRAINT "ProjectDocumentVersion_sizeBytes_positive" CHECK ("sizeBytes" > 0)
);

CREATE UNIQUE INDEX "ProjectDocument_projectId_kind_title_key" ON "ProjectDocument"("projectId", "kind", "title");
CREATE UNIQUE INDEX "ProjectDocument_id_institutionId_key" ON "ProjectDocument"("id", "institutionId");
CREATE INDEX "ProjectDocument_institutionId_projectId_idx" ON "ProjectDocument"("institutionId", "projectId");
CREATE UNIQUE INDEX "ProjectDocumentVersion_storageKey_key" ON "ProjectDocumentVersion"("storageKey");
CREATE UNIQUE INDEX "ProjectDocumentVersion_documentId_versionNumber_key" ON "ProjectDocumentVersion"("documentId", "versionNumber");
CREATE INDEX "ProjectDocumentVersion_institutionId_documentId_createdAt_idx" ON "ProjectDocumentVersion"("institutionId", "documentId", "createdAt");

ALTER TABLE "ProjectDocument" ADD CONSTRAINT "ProjectDocument_institutionId_fkey" FOREIGN KEY ("institutionId") REFERENCES "Institution"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ProjectDocument" ADD CONSTRAINT "ProjectDocument_projectId_institutionId_fkey" FOREIGN KEY ("projectId", "institutionId") REFERENCES "Project"("id", "institutionId") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ProjectDocument" ADD CONSTRAINT "ProjectDocument_createdByUserId_fkey" FOREIGN KEY ("createdByUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "ProjectDocumentVersion" ADD CONSTRAINT "ProjectDocumentVersion_institutionId_fkey" FOREIGN KEY ("institutionId") REFERENCES "Institution"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ProjectDocumentVersion" ADD CONSTRAINT "ProjectDocumentVersion_documentId_institutionId_fkey" FOREIGN KEY ("documentId", "institutionId") REFERENCES "ProjectDocument"("id", "institutionId") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ProjectDocumentVersion" ADD CONSTRAINT "ProjectDocumentVersion_uploadedByUserId_fkey" FOREIGN KEY ("uploadedByUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "ProjectDocumentVersion" ADD CONSTRAINT "ProjectDocumentVersion_reviewedByUserId_fkey" FOREIGN KEY ("reviewedByUserId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
