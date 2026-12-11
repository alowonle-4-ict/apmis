import { Body, Controller, Get, HttpCode, Logger, NotFoundException, Param, ParseUUIDPipe, Patch, Post, Req, UnauthorizedException, UseGuards, type RawBodyRequest } from "@nestjs/common";
import { ApiExcludeEndpoint, ApiOperation, ApiTags } from "@nestjs/swagger";
import { SkipThrottle, Throttle } from "@nestjs/throttler";
import type { Request } from "express";
import { AccessTokenGuard } from "../auth/access-token.guard";
import type { AuthenticatedRequest } from "../auth/auth.types";
import { PermissionGuard } from "../auth/permission.guard";
import { RequirePermissions } from "../auth/permissions";
import { CreateFeeItemDto, InitiatePaymentDto, IssueInvoiceDto, RecordManualPaymentDto, UpdateFeeItemDto, VerifyPaymentDto } from "../institution-management.dto";
import { FeesService } from "./fees.service";
import { isValidPaystackSignature } from "./payment-rules";
import { PaystackClient } from "./paystack.client";

@ApiTags("fees and invoices")
@Controller("institutions/:institutionId")
@UseGuards(AccessTokenGuard, PermissionGuard)
export class FeesController {
  constructor(private readonly fees: FeesService) {}

  @Get("fee-items")
  @RequirePermissions("fees:manage")
  @ApiOperation({ summary: "List fee items" })
  listFeeItems(@Param("institutionId", ParseUUIDPipe) id: string) { return this.fees.listFeeItems(id); }

  @Post("fee-items")
  @RequirePermissions("fees:manage")
  @ApiOperation({ summary: "Create a postgraduate fee item (amount in minor units)" })
  createFeeItem(@Param("institutionId", ParseUUIDPipe) id: string, @Body() dto: CreateFeeItemDto) { return this.fees.createFeeItem(id, dto); }

  @Patch("fee-items/:feeItemId")
  @RequirePermissions("fees:manage")
  @ApiOperation({ summary: "Rename, reprice or deactivate a fee item (existing invoices are unaffected)" })
  updateFeeItem(@Param("institutionId", ParseUUIDPipe) id: string, @Param("feeItemId", ParseUUIDPipe) feeItemId: string, @Body() dto: UpdateFeeItemDto) { return this.fees.updateFeeItem(id, feeItemId, dto); }

  @Get("invoices")
  @RequirePermissions("fees:read")
  @ApiOperation({ summary: "List invoices (students see only their own)" })
  listInvoices(@Param("institutionId", ParseUUIDPipe) id: string, @Req() request: AuthenticatedRequest) { return this.fees.listInvoices(id, request.user!.sub); }

  @Get("invoices/summary")
  @RequirePermissions("fees:manage")
  @ApiOperation({ summary: "Billed, collected and outstanding totals" })
  summary(@Param("institutionId", ParseUUIDPipe) id: string) { return this.fees.summary(id); }

  @Post("invoices")
  @RequirePermissions("fees:manage")
  @ApiOperation({ summary: "Issue an invoice to a postgraduate student" })
  issue(@Param("institutionId", ParseUUIDPipe) id: string, @Req() request: AuthenticatedRequest, @Body() dto: IssueInvoiceDto) { return this.fees.issueInvoice(id, request.user!.sub, dto); }

  @Post("invoices/:invoiceId/cancel")
  @RequirePermissions("fees:manage")
  @ApiOperation({ summary: "Cancel an unpaid invoice" })
  cancel(@Param("institutionId", ParseUUIDPipe) id: string, @Param("invoiceId", ParseUUIDPipe) invoiceId: string) { return this.fees.cancelInvoice(id, invoiceId); }

  @Post("invoices/:invoiceId/payments/online")
  @RequirePermissions("fees:read")
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @ApiOperation({ summary: "Start a Paystack payment for the signed-in student's invoice" })
  payOnline(@Param("institutionId", ParseUUIDPipe) id: string, @Param("invoiceId", ParseUUIDPipe) invoiceId: string, @Req() request: AuthenticatedRequest, @Body() dto: InitiatePaymentDto) {
    return this.fees.initiateOnlinePayment(id, invoiceId, request.user!.sub, dto);
  }

  @Post("invoices/:invoiceId/payments/manual")
  @RequirePermissions("fees:manage")
  @ApiOperation({ summary: "Record a bank-transfer payment that bursary staff have confirmed" })
  recordManual(@Param("institutionId", ParseUUIDPipe) id: string, @Param("invoiceId", ParseUUIDPipe) invoiceId: string, @Req() request: AuthenticatedRequest, @Body() dto: RecordManualPaymentDto) {
    return this.fees.recordManualPayment(id, invoiceId, request.user!.sub, dto);
  }
}

@ApiTags("payments")
@Controller("payments")
export class PaymentsController {
  private readonly logger = new Logger(PaymentsController.name);
  constructor(private readonly fees: FeesService, private readonly paystack: PaystackClient) {}

  @Post("verify")
  @UseGuards(AccessTokenGuard)
  @HttpCode(200)
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  @ApiOperation({ summary: "Confirm a payment after the provider redirect (re-verified server-side)" })
  verify(@Req() request: AuthenticatedRequest, @Body() dto: VerifyPaymentDto) { return this.fees.verifyReference(dto.reference, request.user!.sub); }

  @Post("webhooks/paystack")
  @HttpCode(200)
  @SkipThrottle()
  @ApiExcludeEndpoint()
  async paystackWebhook(@Req() request: RawBodyRequest<Request>) {
    const secret = this.paystack.secretKey;
    if (!secret || !isValidPaystackSignature(request.rawBody, request.get("x-paystack-signature"), secret)) throw new UnauthorizedException("Invalid signature.");
    const event = request.body as { event?: string; data?: { reference?: unknown } } | undefined;
    const reference = typeof event?.data?.reference === "string" ? event.data.reference : "";
    if (event?.event !== "charge.success" || !/^APM-[0-9a-f-]{36}$/.test(reference)) return { received: true };
    try { await this.fees.verifyReference(reference, null); }
    catch (error) {
      // Unknown references are acknowledged; anything else (e.g. provider unreachable) returns an error so Paystack retries.
      if (error instanceof NotFoundException) return { received: true };
      this.logger.warn(`Webhook verification for ${reference} did not complete: ${error instanceof Error ? error.message : String(error)}`);
      throw error;
    }
    return { received: true };
  }
}
