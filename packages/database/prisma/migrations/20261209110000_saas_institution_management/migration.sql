CREATE TYPE "InstitutionStatus" AS ENUM ('PENDING', 'ACTIVE', 'SUSPENDED');
CREATE TYPE "SubscriptionStatus" AS ENUM ('TRIAL', 'ACTIVE', 'EXPIRED', 'CANCELLED');
CREATE TYPE "Qualification" AS ENUM ('UNDERGRADUATE', 'PGD', 'MSC', 'PHD');

ALTER TABLE "Institution" ADD COLUMN "status" "InstitutionStatus" NOT NULL DEFAULT 'ACTIVE';

CREATE TABLE "SubscriptionPlan" (
  "id" UUID NOT NULL,
  "code" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "description" TEXT NOT NULL DEFAULT '',
  "monthlyPriceMinor" INTEGER NOT NULL DEFAULT 0,
  "currency" VARCHAR(3) NOT NULL DEFAULT 'NGN',
  "maxUsers" INTEGER NOT NULL DEFAULT 100,
  "maxProjects" INTEGER NOT NULL DEFAULT 500,
  "storageLimitGb" INTEGER NOT NULL DEFAULT 20,
  "active" BOOLEAN NOT NULL DEFAULT true,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "SubscriptionPlan_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "InstitutionSubscription" (
  "id" UUID NOT NULL,
  "institutionId" UUID NOT NULL,
  "planId" UUID NOT NULL,
  "status" "SubscriptionStatus" NOT NULL DEFAULT 'ACTIVE',
  "startsAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "endsAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "InstitutionSubscription_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "InstitutionSettings" (
  "id" UUID NOT NULL,
  "institutionId" UUID NOT NULL,
  "academicYearStartMonth" INTEGER NOT NULL DEFAULT 9,
  "timezone" TEXT NOT NULL DEFAULT 'Africa/Lagos',
  "allowCrossInstitutionComparison" BOOLEAN NOT NULL DEFAULT false,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "InstitutionSettings_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "Faculty" (
  "id" UUID NOT NULL,
  "institutionId" UUID NOT NULL,
  "name" TEXT NOT NULL,
  "code" VARCHAR(32) NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "Faculty_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "Department" (
  "id" UUID NOT NULL,
  "institutionId" UUID NOT NULL,
  "facultyId" UUID NOT NULL,
  "name" TEXT NOT NULL,
  "code" VARCHAR(32) NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "Department_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "Programme" (
  "id" UUID NOT NULL,
  "institutionId" UUID NOT NULL,
  "departmentId" UUID NOT NULL,
  "name" TEXT NOT NULL,
  "code" VARCHAR(32) NOT NULL,
  "qualification" "Qualification" NOT NULL DEFAULT 'UNDERGRADUATE',
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "Programme_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "AcademicSession" (
  "id" UUID NOT NULL,
  "institutionId" UUID NOT NULL,
  "name" TEXT NOT NULL,
  "startsOn" DATE NOT NULL,
  "endsOn" DATE NOT NULL,
  "isCurrent" BOOLEAN NOT NULL DEFAULT false,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "AcademicSession_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "InstitutionInvitation" (
  "id" UUID NOT NULL,
  "institutionId" UUID NOT NULL,
  "invitedByUserId" UUID NOT NULL,
  "email" TEXT NOT NULL,
  "tokenHash" TEXT NOT NULL,
  "expiresAt" TIMESTAMP(3) NOT NULL,
  "acceptedAt" TIMESTAMP(3),
  "revokedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "InstitutionInvitation_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "SubscriptionPlan_code_key" ON "SubscriptionPlan"("code");
CREATE INDEX "SubscriptionPlan_active_name_idx" ON "SubscriptionPlan"("active", "name");
CREATE INDEX "InstitutionSubscription_institutionId_status_startsAt_idx" ON "InstitutionSubscription"("institutionId", "status", "startsAt");
CREATE INDEX "InstitutionSubscription_planId_idx" ON "InstitutionSubscription"("planId");
CREATE UNIQUE INDEX "InstitutionSettings_institutionId_key" ON "InstitutionSettings"("institutionId");
CREATE UNIQUE INDEX "Faculty_institutionId_code_key" ON "Faculty"("institutionId", "code");
CREATE UNIQUE INDEX "Faculty_institutionId_name_key" ON "Faculty"("institutionId", "name");
CREATE UNIQUE INDEX "Faculty_id_institutionId_key" ON "Faculty"("id", "institutionId");
CREATE INDEX "Faculty_institutionId_name_idx" ON "Faculty"("institutionId", "name");
CREATE UNIQUE INDEX "Department_institutionId_code_key" ON "Department"("institutionId", "code");
CREATE UNIQUE INDEX "Department_institutionId_name_key" ON "Department"("institutionId", "name");
CREATE UNIQUE INDEX "Department_id_institutionId_key" ON "Department"("id", "institutionId");
CREATE INDEX "Department_institutionId_facultyId_idx" ON "Department"("institutionId", "facultyId");
CREATE UNIQUE INDEX "Programme_institutionId_code_key" ON "Programme"("institutionId", "code");
CREATE UNIQUE INDEX "Programme_institutionId_name_key" ON "Programme"("institutionId", "name");
CREATE INDEX "Programme_institutionId_departmentId_idx" ON "Programme"("institutionId", "departmentId");
CREATE UNIQUE INDEX "AcademicSession_institutionId_name_key" ON "AcademicSession"("institutionId", "name");
CREATE UNIQUE INDEX "AcademicSession_one_current_per_institution" ON "AcademicSession"("institutionId") WHERE "isCurrent" = true;
CREATE INDEX "AcademicSession_institutionId_isCurrent_idx" ON "AcademicSession"("institutionId", "isCurrent");
CREATE UNIQUE INDEX "InstitutionInvitation_tokenHash_key" ON "InstitutionInvitation"("tokenHash");
CREATE INDEX "InstitutionInvitation_institutionId_email_acceptedAt_idx" ON "InstitutionInvitation"("institutionId", "email", "acceptedAt");
CREATE INDEX "InstitutionInvitation_expiresAt_acceptedAt_idx" ON "InstitutionInvitation"("expiresAt", "acceptedAt");

ALTER TABLE "InstitutionSubscription" ADD CONSTRAINT "InstitutionSubscription_institutionId_fkey" FOREIGN KEY ("institutionId") REFERENCES "Institution"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "InstitutionSubscription" ADD CONSTRAINT "InstitutionSubscription_planId_fkey" FOREIGN KEY ("planId") REFERENCES "SubscriptionPlan"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "InstitutionSettings" ADD CONSTRAINT "InstitutionSettings_institutionId_fkey" FOREIGN KEY ("institutionId") REFERENCES "Institution"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "Faculty" ADD CONSTRAINT "Faculty_institutionId_fkey" FOREIGN KEY ("institutionId") REFERENCES "Institution"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "Department" ADD CONSTRAINT "Department_institutionId_fkey" FOREIGN KEY ("institutionId") REFERENCES "Institution"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "Department" ADD CONSTRAINT "Department_facultyId_institutionId_fkey" FOREIGN KEY ("facultyId", "institutionId") REFERENCES "Faculty"("id", "institutionId") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "Programme" ADD CONSTRAINT "Programme_institutionId_fkey" FOREIGN KEY ("institutionId") REFERENCES "Institution"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "Programme" ADD CONSTRAINT "Programme_departmentId_institutionId_fkey" FOREIGN KEY ("departmentId", "institutionId") REFERENCES "Department"("id", "institutionId") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "AcademicSession" ADD CONSTRAINT "AcademicSession_institutionId_fkey" FOREIGN KEY ("institutionId") REFERENCES "Institution"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "InstitutionInvitation" ADD CONSTRAINT "InstitutionInvitation_institutionId_fkey" FOREIGN KEY ("institutionId") REFERENCES "Institution"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "InstitutionInvitation" ADD CONSTRAINT "InstitutionInvitation_invitedByUserId_fkey" FOREIGN KEY ("invitedByUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

INSERT INTO "SubscriptionPlan" ("id", "code", "name", "description", "monthlyPriceMinor", "currency", "maxUsers", "maxProjects", "storageLimitGb", "active", "updatedAt")
VALUES ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'pilot', 'Pilot', 'Starter plan for initial institution setup.', 0, 'NGN', 100, 500, 20, true, CURRENT_TIMESTAMP);

INSERT INTO "InstitutionSettings" ("id", "institutionId", "updatedAt")
SELECT gen_random_uuid(), "id", CURRENT_TIMESTAMP FROM "Institution";

INSERT INTO "InstitutionSubscription" ("id", "institutionId", "planId", "status", "updatedAt")
SELECT gen_random_uuid(), i."id", p."id", 'TRIAL', CURRENT_TIMESTAMP
FROM "Institution" i CROSS JOIN "SubscriptionPlan" p WHERE p."code" = 'pilot';
