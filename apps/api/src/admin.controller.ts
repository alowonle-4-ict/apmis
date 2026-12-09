import { Controller, Get, UseGuards } from "@nestjs/common";
import { ApiOperation, ApiTags } from "@nestjs/swagger";
import { AuthService } from "./auth/auth.service";
import { AccessTokenGuard } from "./auth/access-token.guard";
import { PermissionGuard } from "./auth/permission.guard";
import { RequirePermissions } from "./auth/permissions";

@ApiTags("platform administration")
@Controller("admin")
@UseGuards(AccessTokenGuard, PermissionGuard)
export class AdminController {
  constructor(private readonly auth: AuthService) {}

  @Get("overview")
  @RequirePermissions("platform:overview")
  @ApiOperation({ summary: "Read aggregate platform setup counts (SaaS administrators only)" })
  overview() { return this.auth.platformSummary(); }
}
