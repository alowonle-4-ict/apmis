import { Controller, Get, Req, UseGuards } from "@nestjs/common";
import { ApiOperation, ApiTags } from "@nestjs/swagger";
import type { Request } from "express";
import { AccessTokenGuard } from "./auth/access-token.guard";
import { AuthService } from "./auth/auth.service";
import { PermissionGuard } from "./auth/permission.guard";
import { RequirePermissions } from "./auth/permissions";

@ApiTags("institutions")
@Controller("institutions")
@UseGuards(AccessTokenGuard, PermissionGuard)
export class InstitutionController {
  constructor(private readonly auth: AuthService) {}

  @Get("current")
  @RequirePermissions("institution:read")
  @ApiOperation({ summary: "Read the institution workspace scoped to the current user" })
  current(@Req() request: Request & { user?: { sub: string } }) {
    return this.auth.institutionSummary(request.user!.sub);
  }
}
