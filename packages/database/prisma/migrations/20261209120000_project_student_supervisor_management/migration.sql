CREATE TYPE "ProjectStatus" AS ENUM ('DRAFT', 'REGISTERED', 'ON_HOLD');

ALTER TABLE "InstitutionInvitation" ADD COLUMN "role" "Role" NOT NULL DEFAULT 'INSTITUTION_ADMIN';
CREATE UNIQUE INDEX "Programme_id_institutionId_key" ON "Programme"("id", "institutionId");
CREATE UNIQUE INDEX "AcademicSession_id_institutionId_key" ON "AcademicSession"("id", "institutionId");

CREATE TABLE "StudentProfile" (
  "id" UUID NOT NULL,
  "institutionId" UUID NOT NULL,
  "userId" UUID NOT NULL,
  "programmeId" UUID NOT NULL,
  "academicSessionId" UUID NOT NULL,
  "matriculationNumber" VARCHAR(80) NOT NULL,
  "phoneNumber" VARCHAR(32),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "StudentProfile_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "SupervisorProfile" (
  "id" UUID NOT NULL,
  "institutionId" UUID NOT NULL,
  "userId" UUID NOT NULL,
  "employeeNumber" VARCHAR(80),
  "jobTitle" VARCHAR(120),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "SupervisorProfile_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "Project" (
  "id" UUID NOT NULL,
  "institutionId" UUID NOT NULL,
  "studentProfileId" UUID NOT NULL,
  "createdByUserId" UUID NOT NULL,
  "reference" VARCHAR(40) NOT NULL,
  "title" VARCHAR(500) NOT NULL,
  "researchAim" TEXT NOT NULL,
  "problemStatement" TEXT NOT NULL,
  "generalObjective" TEXT NOT NULL,
  "specificObjectives" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  "researchQuestions" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  "abstract" TEXT,
  "researchScope" TEXT,
  "methodology" TEXT,
  "status" "ProjectStatus" NOT NULL DEFAULT 'DRAFT',
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "Project_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "ProjectSupervisor" (
  "id" UUID NOT NULL,
  "institutionId" UUID NOT NULL,
  "projectId" UUID NOT NULL,
  "supervisorProfileId" UUID NOT NULL,
  "isPrincipal" BOOLEAN NOT NULL DEFAULT false,
  "isActive" BOOLEAN NOT NULL DEFAULT true,
  "assignedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "endedAt" TIMESTAMP(3),
  CONSTRAINT "ProjectSupervisor_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "StudentProfile_institutionId_matriculationNumber_key" ON "StudentProfile"("institutionId", "matriculationNumber");
CREATE UNIQUE INDEX "StudentProfile_institutionId_userId_key" ON "StudentProfile"("institutionId", "userId");
CREATE UNIQUE INDEX "StudentProfile_id_institutionId_key" ON "StudentProfile"("id", "institutionId");
CREATE INDEX "StudentProfile_institutionId_programmeId_academicSessionId_idx" ON "StudentProfile"("institutionId", "programmeId", "academicSessionId");
CREATE UNIQUE INDEX "SupervisorProfile_institutionId_userId_key" ON "SupervisorProfile"("institutionId", "userId");
CREATE UNIQUE INDEX "SupervisorProfile_institutionId_employeeNumber_key" ON "SupervisorProfile"("institutionId", "employeeNumber");
CREATE UNIQUE INDEX "SupervisorProfile_id_institutionId_key" ON "SupervisorProfile"("id", "institutionId");
CREATE INDEX "SupervisorProfile_institutionId_jobTitle_idx" ON "SupervisorProfile"("institutionId", "jobTitle");
CREATE UNIQUE INDEX "Project_institutionId_reference_key" ON "Project"("institutionId", "reference");
CREATE UNIQUE INDEX "Project_id_institutionId_key" ON "Project"("id", "institutionId");
CREATE INDEX "Project_institutionId_status_createdAt_idx" ON "Project"("institutionId", "status", "createdAt");
CREATE INDEX "Project_institutionId_studentProfileId_idx" ON "Project"("institutionId", "studentProfileId");
CREATE UNIQUE INDEX "ProjectSupervisor_projectId_supervisorProfileId_key" ON "ProjectSupervisor"("projectId", "supervisorProfileId");
CREATE INDEX "ProjectSupervisor_institutionId_supervisorProfileId_isActive_idx" ON "ProjectSupervisor"("institutionId", "supervisorProfileId", "isActive");
CREATE INDEX "ProjectSupervisor_institutionId_projectId_isActive_idx" ON "ProjectSupervisor"("institutionId", "projectId", "isActive");
CREATE UNIQUE INDEX "ProjectSupervisor_one_active_principal" ON "ProjectSupervisor"("projectId") WHERE "isPrincipal" = true AND "isActive" = true;

ALTER TABLE "StudentProfile" ADD CONSTRAINT "StudentProfile_institutionId_fkey" FOREIGN KEY ("institutionId") REFERENCES "Institution"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "StudentProfile" ADD CONSTRAINT "StudentProfile_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "StudentProfile" ADD CONSTRAINT "StudentProfile_programmeId_institutionId_fkey" FOREIGN KEY ("programmeId", "institutionId") REFERENCES "Programme"("id", "institutionId") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "StudentProfile" ADD CONSTRAINT "StudentProfile_academicSessionId_institutionId_fkey" FOREIGN KEY ("academicSessionId", "institutionId") REFERENCES "AcademicSession"("id", "institutionId") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "SupervisorProfile" ADD CONSTRAINT "SupervisorProfile_institutionId_fkey" FOREIGN KEY ("institutionId") REFERENCES "Institution"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "SupervisorProfile" ADD CONSTRAINT "SupervisorProfile_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "Project" ADD CONSTRAINT "Project_institutionId_fkey" FOREIGN KEY ("institutionId") REFERENCES "Institution"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "Project" ADD CONSTRAINT "Project_studentProfileId_institutionId_fkey" FOREIGN KEY ("studentProfileId", "institutionId") REFERENCES "StudentProfile"("id", "institutionId") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "Project" ADD CONSTRAINT "Project_createdByUserId_fkey" FOREIGN KEY ("createdByUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "ProjectSupervisor" ADD CONSTRAINT "ProjectSupervisor_institutionId_fkey" FOREIGN KEY ("institutionId") REFERENCES "Institution"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ProjectSupervisor" ADD CONSTRAINT "ProjectSupervisor_projectId_institutionId_fkey" FOREIGN KEY ("projectId", "institutionId") REFERENCES "Project"("id", "institutionId") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ProjectSupervisor" ADD CONSTRAINT "ProjectSupervisor_supervisorProfileId_institutionId_fkey" FOREIGN KEY ("supervisorProfileId", "institutionId") REFERENCES "SupervisorProfile"("id", "institutionId") ON DELETE RESTRICT ON UPDATE CASCADE;
