import { Module } from "@nestjs/common";
import { JwtModule } from "@nestjs/jwt";
import { AccessTokenGuard } from "./access-token.guard";
import { AuthController } from "./auth.controller";
import { AuthService } from "./auth.service";
import { PermissionGuard } from "./permission.guard";
import { InstitutionController } from "../institution.controller";
import { AdminController } from "../admin.controller";
import { InstitutionManagementController } from "../institution-management.controller";
import { SaasManagementController } from "../saas-management.controller";
import { InstitutionManagementService } from "../institution-management.service";
import { InstitutionInvitationController } from "../institution-invitation.controller";

@Module({
  imports: [JwtModule.register({ secret: process.env.JWT_ACCESS_SECRET })],
  controllers: [AuthController, InstitutionController, AdminController, InstitutionManagementController, SaasManagementController, InstitutionInvitationController],
  providers: [AuthService, InstitutionManagementService, AccessTokenGuard, PermissionGuard],
  exports: [AccessTokenGuard, PermissionGuard, InstitutionManagementService]
})
export class AuthModule {}
