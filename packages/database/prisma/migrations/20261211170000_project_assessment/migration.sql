-- Phase 7: internal assessment and external examination
ALTER TYPE "ProjectStatus" ADD VALUE 'INTERNAL_ASSESSMENT';
ALTER TYPE "ProjectStatus" ADD VALUE 'EXTERNAL_EXAMINATION';
ALTER TYPE "ProjectStatus" ADD VALUE 'COMPLETED';

CREATE TYPE "AssessmentKind" AS ENUM ('INTERNAL', 'EXTERNAL');
CREATE TYPE "AssessmentRecommendation" AS ENUM ('PASS', 'MINOR_CORRECTIONS', 'MAJOR_CORRECTIONS', 'FAIL');

ALTER TABLE "Project" ADD COLUMN "assessmentRound" INTEGER NOT NULL DEFAULT 1;
ALTER TABLE "Project" ADD COLUMN "completedAt" TIMESTAMP(3);
ALTER TABLE "Project" ADD CONSTRAINT "Project_assessmentRound_positive" CHECK ("assessmentRound" >= 1);

CREATE TABLE "ProjectAssessor" (
  "id" UUID NOT NULL,
  "institutionId" UUID NOT NULL,
  "projectId" UUID NOT NULL,
  "userId" UUID NOT NULL,
  "kind" "AssessmentKind" NOT NULL,
  "isActive" BOOLEAN NOT NULL DEFAULT true,
  "assignedByUserId" UUID NOT NULL,
  "assignedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "endedAt" TIMESTAMP(3),
  CONSTRAINT "ProjectAssessor_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "ProjectAssessmentReport" (
  "id" UUID NOT NULL,
  "institutionId" UUID NOT NULL,
  "projectId" UUID NOT NULL,
  "assessorId" UUID NOT NULL,
  "kind" "AssessmentKind" NOT NULL,
  "round" INTEGER NOT NULL,
  "score" INTEGER NOT NULL,
  "recommendation" "AssessmentRecommendation" NOT NULL,
  "comments" TEXT NOT NULL,
  "submittedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "ProjectAssessmentReport_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "ProjectAssessmentReport_score_range" CHECK ("score" BETWEEN 0 AND 100),
  CONSTRAINT "ProjectAssessmentReport_round_positive" CHECK ("round" >= 1)
);

CREATE TABLE "ProjectStageEvent" (
  "id" UUID NOT NULL,
  "institutionId" UUID NOT NULL,
  "projectId" UUID NOT NULL,
  "fromStatus" "ProjectStatus" NOT NULL,
  "toStatus" "ProjectStatus" NOT NULL,
  "round" INTEGER NOT NULL,
  "note" TEXT,
  "actorUserId" UUID NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "ProjectStageEvent_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "ProjectAssessor_projectId_userId_kind_key" ON "ProjectAssessor"("projectId", "userId", "kind");
CREATE UNIQUE INDEX "ProjectAssessor_id_institutionId_key" ON "ProjectAssessor"("id", "institutionId");
CREATE INDEX "ProjectAssessor_institutionId_userId_isActive_idx" ON "ProjectAssessor"("institutionId", "userId", "isActive");
CREATE INDEX "ProjectAssessor_institutionId_projectId_kind_isActive_idx" ON "ProjectAssessor"("institutionId", "projectId", "kind", "isActive");
CREATE UNIQUE INDEX "ProjectAssessmentReport_assessorId_round_key" ON "ProjectAssessmentReport"("assessorId", "round");
CREATE INDEX "ProjectAssessmentReport_institutionId_projectId_round_idx" ON "ProjectAssessmentReport"("institutionId", "projectId", "round");
CREATE INDEX "ProjectStageEvent_institutionId_projectId_createdAt_idx" ON "ProjectStageEvent"("institutionId", "projectId", "createdAt");

ALTER TABLE "ProjectAssessor" ADD CONSTRAINT "ProjectAssessor_institutionId_fkey" FOREIGN KEY ("institutionId") REFERENCES "Institution"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ProjectAssessor" ADD CONSTRAINT "ProjectAssessor_projectId_institutionId_fkey" FOREIGN KEY ("projectId", "institutionId") REFERENCES "Project"("id", "institutionId") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ProjectAssessor" ADD CONSTRAINT "ProjectAssessor_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "ProjectAssessor" ADD CONSTRAINT "ProjectAssessor_assignedByUserId_fkey" FOREIGN KEY ("assignedByUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "ProjectAssessmentReport" ADD CONSTRAINT "ProjectAssessmentReport_institutionId_fkey" FOREIGN KEY ("institutionId") REFERENCES "Institution"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ProjectAssessmentReport" ADD CONSTRAINT "ProjectAssessmentReport_projectId_institutionId_fkey" FOREIGN KEY ("projectId", "institutionId") REFERENCES "Project"("id", "institutionId") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ProjectAssessmentReport" ADD CONSTRAINT "ProjectAssessmentReport_assessorId_institutionId_fkey" FOREIGN KEY ("assessorId", "institutionId") REFERENCES "ProjectAssessor"("id", "institutionId") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "ProjectStageEvent" ADD CONSTRAINT "ProjectStageEvent_institutionId_fkey" FOREIGN KEY ("institutionId") REFERENCES "Institution"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ProjectStageEvent" ADD CONSTRAINT "ProjectStageEvent_projectId_institutionId_fkey" FOREIGN KEY ("projectId", "institutionId") REFERENCES "Project"("id", "institutionId") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ProjectStageEvent" ADD CONSTRAINT "ProjectStageEvent_actorUserId_fkey" FOREIGN KEY ("actorUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
