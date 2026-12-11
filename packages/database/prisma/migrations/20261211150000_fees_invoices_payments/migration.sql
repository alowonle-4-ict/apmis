CREATE TYPE "InvoiceStatus" AS ENUM ('ISSUED', 'PARTIALLY_PAID', 'PAID', 'CANCELLED');
CREATE TYPE "PaymentProvider" AS ENUM ('PAYSTACK', 'MANUAL');
CREATE TYPE "PaymentStatus" AS ENUM ('PENDING', 'SUCCESS', 'FAILED');

CREATE TABLE "FeeItem" (
  "id" UUID NOT NULL,
  "institutionId" UUID NOT NULL,
  "code" VARCHAR(32) NOT NULL,
  "name" VARCHAR(160) NOT NULL,
  "amountMinor" INTEGER NOT NULL,
  "currency" CHAR(3) NOT NULL,
  "qualification" "Qualification",
  "isActive" BOOLEAN NOT NULL DEFAULT true,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "FeeItem_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "FeeItem_amount_positive" CHECK ("amountMinor" > 0)
);

CREATE TABLE "Invoice" (
  "id" UUID NOT NULL,
  "institutionId" UUID NOT NULL,
  "studentProfileId" UUID NOT NULL,
  "academicSessionId" UUID NOT NULL,
  "number" VARCHAR(40) NOT NULL,
  "currency" CHAR(3) NOT NULL,
  "totalMinor" INTEGER NOT NULL,
  "paidMinor" INTEGER NOT NULL DEFAULT 0,
  "status" "InvoiceStatus" NOT NULL DEFAULT 'ISSUED',
  "dueDate" DATE NOT NULL,
  "note" VARCHAR(1000),
  "issuedByUserId" UUID NOT NULL,
  "cancelledAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "Invoice_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "Invoice_total_positive" CHECK ("totalMinor" > 0),
  CONSTRAINT "Invoice_paid_within_total" CHECK ("paidMinor" >= 0 AND "paidMinor" <= "totalMinor")
);

CREATE TABLE "InvoiceLine" (
  "id" UUID NOT NULL,
  "invoiceId" UUID NOT NULL,
  "feeItemId" UUID,
  "description" VARCHAR(200) NOT NULL,
  "amountMinor" INTEGER NOT NULL,
  CONSTRAINT "InvoiceLine_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "InvoiceLine_amount_positive" CHECK ("amountMinor" > 0)
);

CREATE TABLE "Payment" (
  "id" UUID NOT NULL,
  "institutionId" UUID NOT NULL,
  "invoiceId" UUID NOT NULL,
  "provider" "PaymentProvider" NOT NULL,
  "reference" VARCHAR(100) NOT NULL,
  "amountMinor" INTEGER NOT NULL,
  "currency" CHAR(3) NOT NULL,
  "status" "PaymentStatus" NOT NULL DEFAULT 'PENDING',
  "initiatedByUserId" UUID NOT NULL,
  "verifiedByUserId" UUID,
  "verifiedAt" TIMESTAMP(3),
  "providerChannel" VARCHAR(40),
  "failureReason" VARCHAR(500),
  "note" VARCHAR(1000),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "Payment_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "Payment_amount_positive" CHECK ("amountMinor" > 0)
);

CREATE UNIQUE INDEX "FeeItem_institutionId_code_key" ON "FeeItem"("institutionId", "code");
CREATE UNIQUE INDEX "FeeItem_id_institutionId_key" ON "FeeItem"("id", "institutionId");
CREATE INDEX "FeeItem_institutionId_isActive_idx" ON "FeeItem"("institutionId", "isActive");
CREATE UNIQUE INDEX "Invoice_institutionId_number_key" ON "Invoice"("institutionId", "number");
CREATE UNIQUE INDEX "Invoice_id_institutionId_key" ON "Invoice"("id", "institutionId");
CREATE INDEX "Invoice_institutionId_status_dueDate_idx" ON "Invoice"("institutionId", "status", "dueDate");
CREATE INDEX "Invoice_institutionId_studentProfileId_idx" ON "Invoice"("institutionId", "studentProfileId");
CREATE INDEX "InvoiceLine_invoiceId_idx" ON "InvoiceLine"("invoiceId");
CREATE UNIQUE INDEX "Payment_reference_key" ON "Payment"("reference");
CREATE INDEX "Payment_institutionId_invoiceId_status_idx" ON "Payment"("institutionId", "invoiceId", "status");
CREATE INDEX "Payment_status_createdAt_idx" ON "Payment"("status", "createdAt");

ALTER TABLE "FeeItem" ADD CONSTRAINT "FeeItem_institutionId_fkey" FOREIGN KEY ("institutionId") REFERENCES "Institution"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "Invoice" ADD CONSTRAINT "Invoice_institutionId_fkey" FOREIGN KEY ("institutionId") REFERENCES "Institution"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "Invoice" ADD CONSTRAINT "Invoice_studentProfileId_institutionId_fkey" FOREIGN KEY ("studentProfileId", "institutionId") REFERENCES "StudentProfile"("id", "institutionId") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "Invoice" ADD CONSTRAINT "Invoice_academicSessionId_institutionId_fkey" FOREIGN KEY ("academicSessionId", "institutionId") REFERENCES "AcademicSession"("id", "institutionId") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "Invoice" ADD CONSTRAINT "Invoice_issuedByUserId_fkey" FOREIGN KEY ("issuedByUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "InvoiceLine" ADD CONSTRAINT "InvoiceLine_invoiceId_fkey" FOREIGN KEY ("invoiceId") REFERENCES "Invoice"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "InvoiceLine" ADD CONSTRAINT "InvoiceLine_feeItemId_fkey" FOREIGN KEY ("feeItemId") REFERENCES "FeeItem"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "Payment" ADD CONSTRAINT "Payment_institutionId_fkey" FOREIGN KEY ("institutionId") REFERENCES "Institution"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "Payment" ADD CONSTRAINT "Payment_invoiceId_institutionId_fkey" FOREIGN KEY ("invoiceId", "institutionId") REFERENCES "Invoice"("id", "institutionId") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "Payment" ADD CONSTRAINT "Payment_initiatedByUserId_fkey" FOREIGN KEY ("initiatedByUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "Payment" ADD CONSTRAINT "Payment_verifiedByUserId_fkey" FOREIGN KEY ("verifiedByUserId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
