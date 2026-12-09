import { Module } from "@nestjs/common";
import { JwtModule } from "@nestjs/jwt";
import { AccessTokenGuard } from "./access-token.guard";
import { AuthController } from "./auth.controller";
import { AuthService } from "./auth.service";
import { PermissionGuard } from "./permission.guard";
import { InstitutionController } from "../institution.controller";
import { AdminController } from "../admin.controller";

@Module({
  imports: [JwtModule.register({ secret: process.env.JWT_ACCESS_SECRET })],
  controllers: [AuthController, InstitutionController, AdminController],
  providers: [AuthService, AccessTokenGuard, PermissionGuard],
  exports: [AccessTokenGuard, PermissionGuard]
})
export class AuthModule {}
