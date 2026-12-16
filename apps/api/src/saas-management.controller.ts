import { Body, Controller, Get, Param, ParseUUIDPipe, Patch, Post, Req, UseGuards } from "@nestjs/common";
import { ApiOperation, ApiTags } from "@nestjs/swagger";
import type { AuthenticatedRequest } from "./auth/auth.types";
import { AccessTokenGuard } from "./auth/access-token.guard";
import { PermissionGuard } from "./auth/permission.guard";
import { RequirePermissions } from "./auth/permissions";
import { AssignSubscriptionDto, BulkInstitutionsDto, CreateInstitutionDto, CreatePlanDto, LinkInstitutionAdminDto, UpdateInstitutionStatusDto, UpdatePlanDto } from "./institution-management.dto";
import { InstitutionManagementService } from "./institution-management.service";

@ApiTags("SaaS administration")
@Controller("admin")
@UseGuards(AccessTokenGuard, PermissionGuard)
export class SaasManagementController {
  constructor(private readonly service: InstitutionManagementService) {}

  @Get("institutions")
  @RequirePermissions("platform:overview")
  @ApiOperation({ summary: "List institutions and their latest subscription and setup counts" })
  listInstitutions() { return this.service.listInstitutions(); }

  @Post("institutions")
  @RequirePermissions("institutions:manage")
  @ApiOperation({ summary: "Register an institution in pending activation state" })
  createInstitution(@Body() dto: CreateInstitutionDto) { return this.service.createInstitution(dto); }

  @Post("institutions/bulk")
  @RequirePermissions("institutions:manage")
  @ApiOperation({ summary: "Register many institutions from spreadsheet rows, with trial plans and optional administrator invitations. All rows must be valid." })
  importInstitutions(@Req() request: AuthenticatedRequest, @Body() dto: BulkInstitutionsDto) { return this.service.importInstitutions(request.user!.sub, dto); }

  @Patch("institutions/:institutionId/status")
  @RequirePermissions("institutions:manage")
  @ApiOperation({ summary: "Activate, suspend or return an institution to pending" })
  updateStatus(@Param("institutionId", ParseUUIDPipe) id: string, @Body() dto: UpdateInstitutionStatusDto) { return this.service.updateInstitutionStatus(id, dto); }

  @Post("institutions/:institutionId/subscriptions")
  @RequirePermissions("subscriptions:manage")
  @ApiOperation({ summary: "Change an institution's active subscription plan" })
  assignSubscription(@Param("institutionId", ParseUUIDPipe) id: string, @Body() dto: AssignSubscriptionDto) { return this.service.assignSubscription(id, dto); }

  @Post("institutions/:institutionId/admins")
  @RequirePermissions("institutions:manage")
  @ApiOperation({ summary: "Assign an existing APMIS account as institution administrator" })
  linkAdmin(@Param("institutionId", ParseUUIDPipe) id: string, @Req() request: AuthenticatedRequest, @Body() dto: LinkInstitutionAdminDto) { return this.service.inviteOrAssignInstitutionAdmin(id, request.user!.sub, dto); }

  @Get("plans")
  @RequirePermissions("platform:overview")
  @ApiOperation({ summary: "List subscription plans" })
  listPlans() { return this.service.listPlans(); }

  @Post("plans")
  @RequirePermissions("platform:overview")
  @ApiOperation({ summary: "Create a subscription plan" })
  createPlan(@Body() dto: CreatePlanDto) { return this.service.createPlan(dto); }

  @Patch("plans/:planId")
  @RequirePermissions("platform:overview")
  @ApiOperation({ summary: "Update plan details or disable it for new subscriptions" })
  updatePlan(@Param("planId", ParseUUIDPipe) id: string, @Body() dto: UpdatePlanDto) { return this.service.updatePlan(id, dto); }
}
