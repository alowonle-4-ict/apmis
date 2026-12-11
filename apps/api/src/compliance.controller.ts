import { Body, Controller, ForbiddenException, Get, Inject, Param, ParseUUIDPipe, Patch, Post, Req, UseGuards } from "@nestjs/common";
import { ApiOperation, ApiTags } from "@nestjs/swagger";
import { Throttle } from "@nestjs/throttler";
import { Role, type PrismaClient } from "@prisma/client";
import { AccessTokenGuard } from "./auth/access-token.guard";
import type { AuthenticatedRequest } from "./auth/auth.types";
import { PermissionGuard } from "./auth/permission.guard";
import { RequirePermissions } from "./auth/permissions";
import { ComplianceService } from "./compliance.service";
import { CheckSimilarityDto, CreateGuidelineDto, UpdateGuidelineDto } from "./institution-management.dto";
import { ProjectManagementService } from "./project-management.service";

const STAFF_ROLES: Role[] = [Role.INSTITUTION_ADMIN, Role.FACULTY_ADMIN, Role.HEAD_OF_DEPARTMENT, Role.PROGRAMME_COORDINATOR, Role.POSTGRADUATE_COORDINATOR];

@ApiTags("guidelines and compliance")
@Controller("institutions/:institutionId")
@UseGuards(AccessTokenGuard, PermissionGuard)
export class ComplianceController {
  constructor(private readonly compliance: ComplianceService, private readonly projects: ProjectManagementService, @Inject("PRISMA") private readonly db: PrismaClient) {}

  @Get("guidelines")
  @RequirePermissions("projects:read")
  @ApiOperation({ summary: "List project guidelines (staff also see inactive ones)" })
  async listGuidelines(@Param("institutionId", ParseUUIDPipe) id: string, @Req() request: AuthenticatedRequest) {
    const roles = await this.db.userRole.findMany({ where: { institutionId: id, userId: request.user!.sub }, select: { role: true } });
    return this.compliance.listGuidelines(id, roles.some(({ role }) => STAFF_ROLES.includes(role)));
  }

  @Post("guidelines")
  @RequirePermissions("guidelines:manage")
  @ApiOperation({ summary: "Publish a project guideline" })
  createGuideline(@Param("institutionId", ParseUUIDPipe) id: string, @Req() request: AuthenticatedRequest, @Body() dto: CreateGuidelineDto) {
    return this.compliance.createGuideline(id, request.user!.sub, dto);
  }

  @Patch("guidelines/:guidelineId")
  @RequirePermissions("guidelines:manage")
  @ApiOperation({ summary: "Edit, retire or reinstate a guideline" })
  updateGuideline(@Param("institutionId", ParseUUIDPipe) id: string, @Param("guidelineId", ParseUUIDPipe) guidelineId: string, @Body() dto: UpdateGuidelineDto) {
    return this.compliance.updateGuideline(id, guidelineId, dto);
  }

  @Get("projects/:projectId/compliance")
  @RequirePermissions("projects:read")
  @ApiOperation({ summary: "Guideline checklist that applies to this project" })
  async checklist(@Param("institutionId", ParseUUIDPipe) id: string, @Param("projectId", ParseUUIDPipe) projectId: string, @Req() request: AuthenticatedRequest) {
    const project = await this.projects.getProject(id, projectId, request.user!.sub);
    return this.compliance.projectChecklist(id, projectId, project.student.programme.qualification);
  }

  @Post("projects/:projectId/compliance/:guidelineId/acknowledge")
  @RequirePermissions("projects:create")
  @ApiOperation({ summary: "Student confirms the project follows a guideline" })
  async acknowledge(@Param("institutionId", ParseUUIDPipe) id: string, @Param("projectId", ParseUUIDPipe) projectId: string, @Param("guidelineId", ParseUUIDPipe) guidelineId: string, @Req() request: AuthenticatedRequest) {
    const project = await this.projects.getProject(id, projectId, request.user!.sub);
    if (project.student.user.id !== request.user!.sub) throw new ForbiddenException("Only the project's student can acknowledge guidelines.");
    return this.compliance.acknowledge(id, projectId, project.student.programme.qualification, guidelineId, request.user!.sub);
  }

  @Post("similarity-check")
  @RequirePermissions("projects:create")
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  @ApiOperation({ summary: "Preview how similar draft proposal text is to existing projects (not recorded)" })
  preview(@Param("institutionId", ParseUUIDPipe) id: string, @Body() dto: CheckSimilarityDto) {
    return this.compliance.previewCheck(id, dto);
  }

  @Get("projects/:projectId/similarity-checks")
  @RequirePermissions("projects:read")
  @ApiOperation({ summary: "Recorded similarity checks for a project" })
  async listChecks(@Param("institutionId", ParseUUIDPipe) id: string, @Param("projectId", ParseUUIDPipe) projectId: string, @Req() request: AuthenticatedRequest) {
    await this.projects.getProject(id, projectId, request.user!.sub);
    return this.compliance.listChecks(id, projectId);
  }

  @Post("projects/:projectId/similarity-checks")
  @RequirePermissions("projects:manage")
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  @ApiOperation({ summary: "Run and record a similarity check for a project" })
  async runCheck(@Param("institutionId", ParseUUIDPipe) id: string, @Param("projectId", ParseUUIDPipe) projectId: string, @Req() request: AuthenticatedRequest) {
    await this.projects.getProject(id, projectId, request.user!.sub);
    return this.compliance.recordCheck(this.db, id, projectId, request.user!.sub, { enforce: false });
  }
}
