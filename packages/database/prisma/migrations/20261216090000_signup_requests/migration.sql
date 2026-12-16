-- CreateEnum
CREATE TYPE "SignupKind" AS ENUM ('STUDENT', 'LECTURER');

-- CreateEnum
CREATE TYPE "SignupStatus" AS ENUM ('PENDING', 'APPROVED', 'REJECTED');

-- CreateTable
CREATE TABLE "SignupRequest" (
    "id" UUID NOT NULL,
    "institutionId" UUID NOT NULL,
    "kind" "SignupKind" NOT NULL,
    "email" TEXT NOT NULL,
    "fullName" TEXT NOT NULL,
    "passwordHash" TEXT NOT NULL,
    "phoneNumber" VARCHAR(32),
    "matriculationNumber" VARCHAR(80),
    "programmeId" UUID,
    "academicSessionId" UUID,
    "employeeNumber" VARCHAR(80),
    "jobTitle" VARCHAR(120),
    "status" "SignupStatus" NOT NULL DEFAULT 'PENDING',
    "reviewedByUserId" UUID,
    "reviewedAt" TIMESTAMP(3),
    "decisionNote" VARCHAR(500),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SignupRequest_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "SignupRequest_institutionId_status_createdAt_idx" ON "SignupRequest"("institutionId", "status", "createdAt");

-- CreateIndex
CREATE INDEX "SignupRequest_email_status_idx" ON "SignupRequest"("email", "status");

-- AddForeignKey
ALTER TABLE "SignupRequest" ADD CONSTRAINT "SignupRequest_institutionId_fkey" FOREIGN KEY ("institutionId") REFERENCES "Institution"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SignupRequest" ADD CONSTRAINT "SignupRequest_reviewedByUserId_fkey" FOREIGN KEY ("reviewedByUserId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;


-- At most one pending request per email and institution (partial index; not expressible in schema.prisma).
CREATE UNIQUE INDEX "SignupRequest_pending_email_key" ON "SignupRequest"("institutionId", "email") WHERE "status" = 'PENDING';
