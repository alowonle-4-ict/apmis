import { Body, Controller, Delete, Get, Param, ParseUUIDPipe, Post, Req, UseGuards } from "@nestjs/common";
import { ApiOperation, ApiTags } from "@nestjs/swagger";
import { AccessTokenGuard } from "../auth/access-token.guard";
import type { AuthenticatedRequest } from "../auth/auth.types";
import { PermissionGuard } from "../auth/permission.guard";
import { RequirePermissions } from "../auth/permissions";
import { AdvanceAssessmentStageDto, AssignAssessorDto, SubmitAssessmentReportDto } from "../institution-management.dto";
import { AssessmentService } from "./assessment.service";

@ApiTags("assessment and examination")
@Controller("institutions/:institutionId")
@UseGuards(AccessTokenGuard, PermissionGuard)
export class AssessmentController {
  constructor(private readonly assessment: AssessmentService) {}

  @Get("assessors")
  @RequirePermissions("assessments:manage")
  @ApiOperation({ summary: "List accounts that can be assigned as internal assessors or external examiners" })
  candidates(@Param("institutionId", ParseUUIDPipe) id: string) {
    return this.assessment.candidates(id);
  }

  @Get("projects/:projectId/assessment")
  @RequirePermissions("projects:read")
  @ApiOperation({ summary: "Assessment stage, assessors and reports visible to the caller" })
  overview(@Param("institutionId", ParseUUIDPipe) id: string, @Param("projectId", ParseUUIDPipe) projectId: string, @Req() request: AuthenticatedRequest) {
    return this.assessment.overview(id, projectId, request.user!.sub);
  }

  @Post("projects/:projectId/assessors")
  @RequirePermissions("assessments:manage")
  @ApiOperation({ summary: "Assign an internal assessor or external examiner" })
  assign(@Param("institutionId", ParseUUIDPipe) id: string, @Param("projectId", ParseUUIDPipe) projectId: string, @Req() request: AuthenticatedRequest, @Body() dto: AssignAssessorDto) {
    return this.assessment.assign(id, projectId, request.user!.sub, dto);
  }

  @Delete("projects/:projectId/assessors/:assessorId")
  @RequirePermissions("assessments:manage")
  @ApiOperation({ summary: "Remove an assessor who has not reported in the current round" })
  remove(@Param("institutionId", ParseUUIDPipe) id: string, @Param("projectId", ParseUUIDPipe) projectId: string, @Param("assessorId", ParseUUIDPipe) assessorId: string, @Req() request: AuthenticatedRequest) {
    return this.assessment.remove(id, projectId, assessorId, request.user!.sub);
  }

  @Post("projects/:projectId/assessment/reports")
  @RequirePermissions("assessments:submit")
  @ApiOperation({ summary: "Submit your assessment or examiner report for the current round" })
  submit(@Param("institutionId", ParseUUIDPipe) id: string, @Param("projectId", ParseUUIDPipe) projectId: string, @Req() request: AuthenticatedRequest, @Body() dto: SubmitAssessmentReportDto) {
    return this.assessment.submitReport(id, projectId, request.user!.sub, dto);
  }

  @Post("projects/:projectId/assessment/stage")
  @RequirePermissions("assessments:manage")
  @ApiOperation({ summary: "Start internal assessment, start external examination, complete, or return for corrections" })
  advance(@Param("institutionId", ParseUUIDPipe) id: string, @Param("projectId", ParseUUIDPipe) projectId: string, @Req() request: AuthenticatedRequest, @Body() dto: AdvanceAssessmentStageDto) {
    return this.assessment.advance(id, projectId, request.user!.sub, dto);
  }
}
