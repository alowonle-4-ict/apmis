ALTER TABLE "InstitutionSettings" ADD COLUMN "similarityThresholdPercent" INTEGER NOT NULL DEFAULT 40;
ALTER TABLE "InstitutionSettings" ADD CONSTRAINT "InstitutionSettings_similarityThresholdPercent_range" CHECK ("similarityThresholdPercent" BETWEEN 20 AND 95);

CREATE TABLE "ProjectGuideline" (
  "id" UUID NOT NULL,
  "institutionId" UUID NOT NULL,
  "title" VARCHAR(200) NOT NULL,
  "body" TEXT NOT NULL,
  "qualification" "Qualification",
  "isRequired" BOOLEAN NOT NULL DEFAULT true,
  "isActive" BOOLEAN NOT NULL DEFAULT true,
  "createdByUserId" UUID NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "ProjectGuideline_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "ProjectGuidelineAcknowledgement" (
  "id" UUID NOT NULL,
  "institutionId" UUID NOT NULL,
  "projectId" UUID NOT NULL,
  "guidelineId" UUID NOT NULL,
  "acknowledgedByUserId" UUID NOT NULL,
  "acknowledgedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "ProjectGuidelineAcknowledgement_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "ProjectSimilarityCheck" (
  "id" UUID NOT NULL,
  "institutionId" UUID NOT NULL,
  "projectId" UUID NOT NULL,
  "checkedByUserId" UUID NOT NULL,
  "topScore" DOUBLE PRECISION NOT NULL,
  "thresholdPercent" INTEGER NOT NULL,
  "candidateCount" INTEGER NOT NULL,
  "matches" JSONB NOT NULL,
  "overrideReason" VARCHAR(2000),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "ProjectSimilarityCheck_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "ProjectGuideline_id_institutionId_key" ON "ProjectGuideline"("id", "institutionId");
CREATE INDEX "ProjectGuideline_institutionId_isActive_qualification_idx" ON "ProjectGuideline"("institutionId", "isActive", "qualification");
CREATE UNIQUE INDEX "ProjectGuidelineAcknowledgement_projectId_guidelineId_key" ON "ProjectGuidelineAcknowledgement"("projectId", "guidelineId");
CREATE INDEX "ProjectGuidelineAcknowledgement_institutionId_guidelineId_idx" ON "ProjectGuidelineAcknowledgement"("institutionId", "guidelineId");
CREATE INDEX "ProjectSimilarityCheck_institutionId_projectId_createdAt_idx" ON "ProjectSimilarityCheck"("institutionId", "projectId", "createdAt");

ALTER TABLE "ProjectGuideline" ADD CONSTRAINT "ProjectGuideline_institutionId_fkey" FOREIGN KEY ("institutionId") REFERENCES "Institution"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ProjectGuideline" ADD CONSTRAINT "ProjectGuideline_createdByUserId_fkey" FOREIGN KEY ("createdByUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "ProjectGuidelineAcknowledgement" ADD CONSTRAINT "ProjectGuidelineAcknowledgement_institutionId_fkey" FOREIGN KEY ("institutionId") REFERENCES "Institution"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ProjectGuidelineAcknowledgement" ADD CONSTRAINT "ProjectGuidelineAcknowledgement_projectId_institutionId_fkey" FOREIGN KEY ("projectId", "institutionId") REFERENCES "Project"("id", "institutionId") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ProjectGuidelineAcknowledgement" ADD CONSTRAINT "ProjectGuidelineAcknowledgement_guidelineId_institutionId_fkey" FOREIGN KEY ("guidelineId", "institutionId") REFERENCES "ProjectGuideline"("id", "institutionId") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ProjectGuidelineAcknowledgement" ADD CONSTRAINT "ProjectGuidelineAcknowledgement_acknowledgedByUserId_fkey" FOREIGN KEY ("acknowledgedByUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "ProjectSimilarityCheck" ADD CONSTRAINT "ProjectSimilarityCheck_institutionId_fkey" FOREIGN KEY ("institutionId") REFERENCES "Institution"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ProjectSimilarityCheck" ADD CONSTRAINT "ProjectSimilarityCheck_projectId_institutionId_fkey" FOREIGN KEY ("projectId", "institutionId") REFERENCES "Project"("id", "institutionId") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ProjectSimilarityCheck" ADD CONSTRAINT "ProjectSimilarityCheck_checkedByUserId_fkey" FOREIGN KEY ("checkedByUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
