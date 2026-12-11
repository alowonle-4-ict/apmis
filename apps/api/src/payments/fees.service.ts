import { randomUUID } from "node:crypto";
import { BadRequestException, ConflictException, ForbiddenException, Inject, Injectable, Logger, NotFoundException } from "@nestjs/common";
import { InvoiceStatus, PaymentProvider, PaymentStatus, Prisma, Qualification, Role, type PrismaClient } from "@prisma/client";
import type { CreateFeeItemDto, InitiatePaymentDto, IssueInvoiceDto, RecordManualPaymentDto, UpdateFeeItemDto } from "../institution-management.dto";
import { applyToInvoice, evaluateVerification, formatMinor, MIN_ONLINE_PAYMENT_MINOR } from "./payment-rules";
import { PaystackClient } from "./paystack.client";

const FEE_MANAGER_ROLES: Role[] = [Role.INSTITUTION_ADMIN, Role.POSTGRADUATE_COORDINATOR];
const POSTGRADUATE: Qualification[] = [Qualification.PGD, Qualification.MSC, Qualification.PHD];
const person = { select: { id: true, fullName: true } } as const;
const invoiceInclude = {
  student: { select: { id: true, matriculationNumber: true, user: { select: { id: true, fullName: true, email: true } }, programme: { select: { name: true, qualification: true } } } },
  academicSession: { select: { name: true } },
  lines: { select: { id: true, description: true, amountMinor: true } },
  payments: { orderBy: { createdAt: "desc" as const }, select: { id: true, provider: true, reference: true, amountMinor: true, currency: true, status: true, verifiedAt: true, providerChannel: true, failureReason: true, note: true, createdAt: true, initiatedBy: person, verifiedBy: person } }
};

@Injectable()
export class FeesService {
  private readonly logger = new Logger(FeesService.name);
  constructor(@Inject("PRISMA") private readonly db: PrismaClient, private readonly paystack: PaystackClient) {}

  // ---- Fee items --------------------------------------------------------

  listFeeItems(institutionId: string) {
    return this.db.feeItem.findMany({ where: { institutionId }, orderBy: [{ isActive: "desc" }, { name: "asc" }] });
  }

  async createFeeItem(institutionId: string, dto: CreateFeeItemDto) {
    if (dto.qualification && !POSTGRADUATE.includes(dto.qualification)) throw new BadRequestException("Fee items are for postgraduate qualifications only.");
    try {
      return await this.db.feeItem.create({ data: { institutionId, code: dto.code.trim().toUpperCase(), name: dto.name.trim(), amountMinor: dto.amountMinor, currency: dto.currency, qualification: dto.qualification ?? null } });
    } catch (error) { this.unique(error, "A fee item with this code already exists."); }
  }

  async updateFeeItem(institutionId: string, feeItemId: string, dto: UpdateFeeItemDto) {
    const result = await this.db.feeItem.updateMany({ where: { id: feeItemId, institutionId }, data: { ...(dto.name !== undefined ? { name: dto.name.trim() } : {}), ...(dto.amountMinor !== undefined ? { amountMinor: dto.amountMinor } : {}), ...(dto.isActive !== undefined ? { isActive: dto.isActive } : {}) } });
    if (!result.count) throw new NotFoundException("Fee item not found.");
    return this.db.feeItem.findUniqueOrThrow({ where: { id: feeItemId } });
  }

  // ---- Invoices ---------------------------------------------------------

  async listInvoices(institutionId: string, userId: string) {
    const manager = await this.isFeeManager(institutionId, userId);
    return this.db.invoice.findMany({ where: { institutionId, ...(manager ? {} : { student: { userId } }) }, orderBy: { createdAt: "desc" }, take: 500, include: invoiceInclude });
  }

  async summary(institutionId: string) {
    const [billed, byStatus] = await Promise.all([
      this.db.invoice.groupBy({ by: ["currency"], where: { institutionId, status: { not: InvoiceStatus.CANCELLED } }, _sum: { totalMinor: true, paidMinor: true }, _count: true }),
      this.db.invoice.groupBy({ by: ["status"], where: { institutionId }, _count: true })
    ]);
    return {
      byCurrency: billed.map((row) => ({ currency: row.currency, invoices: row._count, billedMinor: row._sum.totalMinor ?? 0, collectedMinor: row._sum.paidMinor ?? 0, outstandingMinor: (row._sum.totalMinor ?? 0) - (row._sum.paidMinor ?? 0) })),
      byStatus: Object.fromEntries(byStatus.map((row) => [row.status, row._count])),
      onlinePaymentsConfigured: this.paystack.configured
    };
  }

  async issueInvoice(institutionId: string, userId: string, dto: IssueInvoiceDto) {
    const ids = [...new Set(dto.feeItemIds)];
    const [student, session, items] = await Promise.all([
      this.db.studentProfile.findFirst({ where: { id: dto.studentProfileId, institutionId }, select: { id: true, programme: { select: { qualification: true } } } }),
      this.db.academicSession.findFirst({ where: { id: dto.academicSessionId, institutionId }, select: { id: true } }),
      this.db.feeItem.findMany({ where: { id: { in: ids }, institutionId, isActive: true } })
    ]);
    if (!student) throw new BadRequestException("Select a student from this institution.");
    if (!POSTGRADUATE.includes(student.programme.qualification)) throw new BadRequestException("Fee invoices can only be issued to postgraduate students.");
    if (!session) throw new BadRequestException("Select an academic session from this institution.");
    if (items.length !== ids.length) throw new BadRequestException("One or more fee items are inactive or do not belong to this institution.");
    const wrongLevel = items.find((item) => item.qualification && item.qualification !== student.programme.qualification);
    if (wrongLevel) throw new BadRequestException(`“${wrongLevel.name}” applies to ${wrongLevel.qualification} students only.`);
    const currencies = new Set(items.map((item) => item.currency));
    if (currencies.size !== 1) throw new BadRequestException("All fee items on an invoice must use the same currency.");
    const dueDate = new Date(`${dto.dueDate}T00:00:00.000Z`);
    if (Number.isNaN(dueDate.getTime()) || dueDate < new Date(new Date().toISOString().slice(0, 10))) throw new BadRequestException("The due date must be today or later.");
    const totalMinor = items.reduce((sum, item) => sum + item.amountMinor, 0);
    if (!Number.isSafeInteger(totalMinor) || totalMinor > 2_000_000_000) throw new BadRequestException("Invoice total is too large.");
    const number = `INV-${new Date().getFullYear()}-${randomUUID().slice(0, 8).toUpperCase()}`;
    try {
      return await this.db.invoice.create({
        data: {
          institutionId, studentProfileId: student.id, academicSessionId: session.id, number, currency: [...currencies][0], totalMinor, dueDate, note: dto.note?.trim() || null, issuedByUserId: userId,
          lines: { create: items.map((item) => ({ feeItemId: item.id, description: item.name, amountMinor: item.amountMinor })) }
        }, include: invoiceInclude
      });
    } catch (error) { this.unique(error, "Invoice number collision; please try again."); }
  }

  async cancelInvoice(institutionId: string, invoiceId: string) {
    return this.db.$transaction(async (tx) => {
      await this.lock(tx, invoiceId);
      const invoice = await tx.invoice.findFirst({ where: { id: invoiceId, institutionId }, select: { id: true, status: true, paidMinor: true } });
      if (!invoice) throw new NotFoundException("Invoice not found.");
      if (invoice.status === InvoiceStatus.CANCELLED) return tx.invoice.findUniqueOrThrow({ where: { id: invoiceId }, include: invoiceInclude });
      if (invoice.paidMinor > 0) throw new ConflictException("An invoice with recorded payments cannot be cancelled.");
      await tx.payment.updateMany({ where: { invoiceId, status: PaymentStatus.PENDING }, data: { status: PaymentStatus.FAILED, failureReason: "Invoice cancelled before payment was confirmed." } });
      return tx.invoice.update({ where: { id: invoiceId }, data: { status: InvoiceStatus.CANCELLED, cancelledAt: new Date() }, include: invoiceInclude });
    });
  }

  // ---- Payments ---------------------------------------------------------

  async initiateOnlinePayment(institutionId: string, invoiceId: string, userId: string, dto: InitiatePaymentDto) {
    const invoice = await this.db.invoice.findFirst({ where: { id: invoiceId, institutionId }, select: { id: true, number: true, status: true, totalMinor: true, paidMinor: true, currency: true, student: { select: { userId: true, user: { select: { email: true } } } } } });
    if (!invoice) throw new NotFoundException("Invoice not found.");
    if (invoice.student.userId !== userId) throw new ForbiddenException("Only the invoiced student can pay this invoice online.");
    if (invoice.status !== InvoiceStatus.ISSUED && invoice.status !== InvoiceStatus.PARTIALLY_PAID) throw new BadRequestException("This invoice is not open for payment.");
    const outstanding = invoice.totalMinor - invoice.paidMinor;
    const amountMinor = dto.amountMinor ?? outstanding;
    if (amountMinor > outstanding) throw new BadRequestException(`You can pay at most the outstanding balance of ${formatMinor(outstanding, invoice.currency)}.`);
    if (amountMinor < Math.min(MIN_ONLINE_PAYMENT_MINOR, outstanding)) throw new BadRequestException(`The minimum online payment is ${formatMinor(Math.min(MIN_ONLINE_PAYMENT_MINOR, outstanding), invoice.currency)}.`);
    const reference = `APM-${randomUUID()}`;
    const payment = await this.db.payment.create({ data: { institutionId, invoiceId, provider: PaymentProvider.PAYSTACK, reference, amountMinor, currency: invoice.currency, initiatedByUserId: userId } });
    try {
      const origin = process.env.WEB_APP_ORIGIN ?? "http://localhost:3000";
      const result = await this.paystack.initialize({ email: invoice.student.user.email, amountMinor, currency: invoice.currency, reference, callbackUrl: `${origin}/payments/callback`, metadata: { invoiceId, invoiceNumber: invoice.number, paymentId: payment.id, institutionId } });
      return { reference, authorizationUrl: result.authorization_url };
    } catch (error) {
      await this.db.payment.update({ where: { id: payment.id }, data: { status: PaymentStatus.FAILED, failureReason: "Could not start the payment with the provider." } });
      throw error;
    }
  }

  /** Verify a payment by asking the provider directly. Safe to call repeatedly (browser redirect, webhook, manual retry). */
  async verifyReference(reference: string, actorUserId: string | null) {
    const payment = await this.db.payment.findUnique({ where: { reference }, select: { id: true, institutionId: true, invoiceId: true, provider: true, status: true, amountMinor: true, currency: true, initiatedByUserId: true } });
    if (!payment) throw new NotFoundException("Payment not found.");
    if (actorUserId && payment.initiatedByUserId !== actorUserId && !(await this.isFeeManager(payment.institutionId, actorUserId))) throw new ForbiddenException("You cannot verify this payment.");
    if (payment.provider !== PaymentProvider.PAYSTACK || payment.status !== PaymentStatus.PENDING) return this.paymentResult(payment.id);

    const outcome = evaluateVerification({ reference, amountMinor: payment.amountMinor, currency: payment.currency }, await this.paystack.verify(reference));
    if (outcome.result === "pending") return this.paymentResult(payment.id);
    if (outcome.result === "mismatch") this.logger.warn(`Payment ${reference} failed verification: ${outcome.reason}`);

    await this.db.$transaction(async (tx) => {
      await this.lock(tx, payment.invoiceId);
      const current = await tx.payment.findUniqueOrThrow({ where: { id: payment.id }, select: { status: true } });
      if (current.status !== PaymentStatus.PENDING) return; // Another request already settled it.
      if (outcome.result !== "success") {
        await tx.payment.update({ where: { id: payment.id }, data: { status: PaymentStatus.FAILED, failureReason: outcome.reason.slice(0, 500), verifiedAt: new Date() } });
        return;
      }
      const invoice = await tx.invoice.findUniqueOrThrow({ where: { id: payment.invoiceId }, select: { status: true, totalMinor: true, paidMinor: true, currency: true } });
      let note: string | null = null;
      if (invoice.status === InvoiceStatus.CANCELLED) {
        note = "Payment received after the invoice was cancelled. Refund review required.";
      } else {
        const applied = applyToInvoice(invoice, payment.amountMinor);
        if (applied.excess > 0) note = `Overpayment of ${formatMinor(applied.excess, invoice.currency)} beyond the balance. Refund review required.`;
        await tx.invoice.update({ where: { id: payment.invoiceId }, data: { paidMinor: applied.paidMinor, status: applied.status } });
      }
      if (note) this.logger.warn(`Payment ${reference}: ${note}`);
      await tx.payment.update({ where: { id: payment.id }, data: { status: PaymentStatus.SUCCESS, verifiedAt: new Date(), providerChannel: outcome.channel, note } });
    });
    return this.paymentResult(payment.id);
  }

  async recordManualPayment(institutionId: string, invoiceId: string, userId: string, dto: RecordManualPaymentDto) {
    const reference = `MAN-${institutionId.slice(0, 8)}-${dto.reference.trim().toUpperCase()}`;
    try {
      return await this.db.$transaction(async (tx) => {
        await this.lock(tx, invoiceId);
        const invoice = await tx.invoice.findFirst({ where: { id: invoiceId, institutionId }, select: { status: true, totalMinor: true, paidMinor: true, currency: true } });
        if (!invoice) throw new NotFoundException("Invoice not found.");
        if (invoice.status !== InvoiceStatus.ISSUED && invoice.status !== InvoiceStatus.PARTIALLY_PAID) throw new BadRequestException("This invoice is not open for payment.");
        const applied = applyToInvoice(invoice, dto.amountMinor);
        if (applied.excess > 0) throw new BadRequestException(`The amount exceeds the outstanding balance of ${formatMinor(invoice.totalMinor - invoice.paidMinor, invoice.currency)}.`);
        await tx.payment.create({ data: { institutionId, invoiceId, provider: PaymentProvider.MANUAL, reference, amountMinor: dto.amountMinor, currency: invoice.currency, status: PaymentStatus.SUCCESS, initiatedByUserId: userId, verifiedByUserId: userId, verifiedAt: new Date(), providerChannel: "bank_transfer", note: dto.note.trim() } });
        return tx.invoice.update({ where: { id: invoiceId }, data: { paidMinor: applied.paidMinor, status: applied.status }, include: invoiceInclude });
      });
    } catch (error) { this.unique(error, "A payment with this bank reference has already been recorded."); }
  }

  private paymentResult(paymentId: string) {
    return this.db.payment.findUniqueOrThrow({ where: { id: paymentId }, select: { reference: true, status: true, amountMinor: true, currency: true, failureReason: true, note: true, verifiedAt: true, invoice: { select: { id: true, number: true, status: true, totalMinor: true, paidMinor: true } } } });
  }

  async isFeeManager(institutionId: string, userId: string) {
    return (await this.db.userRole.count({ where: { institutionId, userId, role: { in: FEE_MANAGER_ROLES } } })) > 0;
  }

  private async lock(tx: Prisma.TransactionClient, invoiceId: string) {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${invoiceId}, 3))`;
  }

  private unique(error: unknown, message: string): never {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") throw new ConflictException(message);
    throw error;
  }
}
