import { Body, Controller, Get, Param, ParseUUIDPipe, Post, Req, UseGuards } from "@nestjs/common";
import { ApiOperation, ApiTags } from "@nestjs/swagger";
import { Throttle } from "@nestjs/throttler";
import { AccessTokenGuard } from "../auth/access-token.guard";
import type { AuthenticatedRequest } from "../auth/auth.types";
import { PermissionGuard } from "../auth/permission.guard";
import { RequirePermissions } from "../auth/permissions";
import { ApproveSignupDto, RejectSignupDto, SignupDto } from "./signup.dto";
import { SignupService } from "./signup.service";

@ApiTags("sign-up")
@Controller("auth/signup")
export class SignupController {
  constructor(private readonly signups: SignupService) {}

  @Get("institutions")
  @ApiOperation({ summary: "Institutions that accept student and lecturer sign-ups" })
  institutions() { return this.signups.listInstitutions(); }

  @Get("institutions/:institutionId/options")
  @ApiOperation({ summary: "Programmes and academic sessions a student can choose when signing up" })
  options(@Param("institutionId", ParseUUIDPipe) id: string) { return this.signups.institutionOptions(id); }

  @Post()
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @ApiOperation({ summary: "Request a student or lecturer account; an institution administrator approves it" })
  submit(@Body() dto: SignupDto) { return this.signups.submit(dto); }
}

@ApiTags("sign-up")
@Controller("institutions/:institutionId/signup-requests")
@UseGuards(AccessTokenGuard, PermissionGuard)
export class SignupReviewController {
  constructor(private readonly signups: SignupService) {}

  @Get()
  @RequirePermissions("people:manage")
  @ApiOperation({ summary: "Pending student and lecturer sign-up requests" })
  list(@Param("institutionId", ParseUUIDPipe) id: string) { return this.signups.listPending(id); }

  @Post(":requestId/approve")
  @RequirePermissions("people:manage")
  @ApiOperation({ summary: "Approve a sign-up: creates the account, role and profile" })
  approve(@Param("institutionId", ParseUUIDPipe) id: string, @Param("requestId", ParseUUIDPipe) requestId: string, @Req() request: AuthenticatedRequest, @Body() dto: ApproveSignupDto) {
    return this.signups.approve(id, requestId, request.user!.sub, dto);
  }

  @Post(":requestId/reject")
  @RequirePermissions("people:manage")
  @ApiOperation({ summary: "Decline a sign-up request" })
  reject(@Param("institutionId", ParseUUIDPipe) id: string, @Param("requestId", ParseUUIDPipe) requestId: string, @Req() request: AuthenticatedRequest, @Body() dto: RejectSignupDto) {
    return this.signups.reject(id, requestId, request.user!.sub, dto);
  }
}
