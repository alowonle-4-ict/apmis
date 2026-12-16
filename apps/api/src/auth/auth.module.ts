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
import { ProjectManagementController } from "../project-management.controller";
import { ProjectManagementService } from "../project-management.service";
import { ProjectDocumentController } from "../project-document.controller";
import { OBJECT_STORAGE, ProjectDocumentService } from "../project-document.service";
import { createObjectStorage } from "../storage/object-storage";
import { ComplianceController } from "../compliance.controller";
import { AssessmentController } from "../assessment/assessment.controller";
import { AssessmentService } from "../assessment/assessment.service";
import { ComplianceService } from "../compliance.service";
import { FeesController, PaymentsController } from "../payments/fees.controller";
import { FeesService } from "../payments/fees.service";
import { PaystackClient } from "../payments/paystack.client";
import { SignupController, SignupReviewController } from "../signup/signup.controller";
import { SignupService } from "../signup/signup.service";

@Module({
  imports: [JwtModule.register({ secret: process.env.JWT_ACCESS_SECRET })],
  controllers: [AuthController, InstitutionController, AdminController, InstitutionManagementController, SaasManagementController, InstitutionInvitationController, ProjectManagementController, ProjectDocumentController, ComplianceController, AssessmentController, FeesController, PaymentsController, SignupController, SignupReviewController],
  providers: [AuthService, SignupService, InstitutionManagementService, ProjectManagementService, ProjectDocumentService, ComplianceService, AssessmentService, FeesService, PaystackClient, { provide: OBJECT_STORAGE, useFactory: createObjectStorage }, AccessTokenGuard, PermissionGuard],
  exports: [AccessTokenGuard, PermissionGuard, InstitutionManagementService]
})
export class AuthModule {}
