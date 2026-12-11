import { Body, Controller, Get, Param, ParseUUIDPipe, Patch, Post, Req, UseGuards } from "@nestjs/common";
import { ApiOperation, ApiTags } from "@nestjs/swagger";
import { AccessTokenGuard } from "./auth/access-token.guard";
import type { AuthenticatedRequest } from "./auth/auth.types";
import { PermissionGuard } from "./auth/permission.guard";
import { RequirePermissions } from "./auth/permissions";
import { AssignProjectSupervisorDto, CreateProjectDto, CreateStudentProfileDto, CreateSupervisorProfileDto, InviteInstitutionMemberDto, UpdateProjectDto, UpdateProjectStatusDto } from "./institution-management.dto";
import { InstitutionManagementService } from "./institution-management.service";
import { ProjectManagementService } from "./project-management.service";

@ApiTags("people and projects")
@Controller("institutions/:institutionId")
@UseGuards(AccessTokenGuard, PermissionGuard)
export class ProjectManagementController {
  constructor(private readonly projects: ProjectManagementService, private readonly institutions: InstitutionManagementService) {}

  @Get("members")
  @RequirePermissions("people:read")
  @ApiOperation({ summary: "List institution members, their roles and pending invitations" })
  listMembers(@Param("institutionId", ParseUUIDPipe) id: string) { return this.projects.listMembers(id); }

  @Post("members/invitations")
  @RequirePermissions("people:manage")
  @ApiOperation({ summary: "Invite a person to the institution with a role, or assign the role to an existing account" })
  inviteMember(@Param("institutionId", ParseUUIDPipe) id: string, @Req() request: AuthenticatedRequest, @Body() dto: InviteInstitutionMemberDto) {
    return this.institutions.inviteInstitutionMember(id, request.user!.sub, dto);
  }

  @Get("students")
  @RequirePermissions("students:read")
  @ApiOperation({ summary: "List student profiles (students see only their own)" })
  listStudents(@Param("institutionId", ParseUUIDPipe) id: string, @Req() request: AuthenticatedRequest) { return this.projects.listStudents(id, request.user!.sub); }

  @Get("students/me")
  @RequirePermissions("students:read")
  @ApiOperation({ summary: "Read the signed-in student's own profile" })
  studentSelf(@Param("institutionId", ParseUUIDPipe) id: string, @Req() request: AuthenticatedRequest) { return this.projects.getStudentSelf(id, request.user!.sub); }

  @Post("students")
  @RequirePermissions("students:manage")
  @ApiOperation({ summary: "Create a student profile for an account holding the Student role" })
  createStudent(@Param("institutionId", ParseUUIDPipe) id: string, @Body() dto: CreateStudentProfileDto) { return this.projects.createStudent(id, dto); }

  @Get("supervisors")
  @RequirePermissions("supervisors:read")
  @ApiOperation({ summary: "List supervisor profiles (supervisors see only their own)" })
  listSupervisors(@Param("institutionId", ParseUUIDPipe) id: string, @Req() request: AuthenticatedRequest) { return this.projects.listSupervisors(id, request.user!.sub); }

  @Post("supervisors")
  @RequirePermissions("supervisors:manage")
  @ApiOperation({ summary: "Create a supervisor profile for an account holding a supervisor role" })
  createSupervisor(@Param("institutionId", ParseUUIDPipe) id: string, @Body() dto: CreateSupervisorProfileDto) { return this.projects.createSupervisor(id, dto); }

  @Get("projects")
  @RequirePermissions("projects:read")
  @ApiOperation({ summary: "List projects visible to the signed-in user" })
  listProjects(@Param("institutionId", ParseUUIDPipe) id: string, @Req() request: AuthenticatedRequest) { return this.projects.listProjects(id, request.user!.sub); }

  @Get("projects/:projectId")
  @RequirePermissions("projects:read")
  @ApiOperation({ summary: "Read one project if the signed-in user may see it" })
  getProject(@Param("institutionId", ParseUUIDPipe) id: string, @Param("projectId", ParseUUIDPipe) projectId: string, @Req() request: AuthenticatedRequest) {
    return this.projects.getProject(id, projectId, request.user!.sub);
  }

  @Post("projects")
  @RequirePermissions("projects:create")
  @ApiOperation({ summary: "Register a draft project for a student" })
  createProject(@Param("institutionId", ParseUUIDPipe) id: string, @Req() request: AuthenticatedRequest, @Body() dto: CreateProjectDto) {
    return this.projects.createProject(id, request.user!.sub, dto);
  }

  @Patch("projects/:projectId")
  @RequirePermissions("projects:create")
  @ApiOperation({ summary: "Edit project details (students may edit only their own draft)" })
  updateProject(@Param("institutionId", ParseUUIDPipe) id: string, @Param("projectId", ParseUUIDPipe) projectId: string, @Req() request: AuthenticatedRequest, @Body() dto: UpdateProjectDto) {
    return this.projects.updateProject(id, projectId, request.user!.sub, dto);
  }

  @Post("projects/:projectId/supervisors")
  @RequirePermissions("projects:manage")
  @ApiOperation({ summary: "Assign a principal or co-supervisor to a project" })
  assignSupervisor(@Param("institutionId", ParseUUIDPipe) id: string, @Param("projectId", ParseUUIDPipe) projectId: string, @Req() request: AuthenticatedRequest, @Body() dto: AssignProjectSupervisorDto) {
    return this.projects.assignSupervisor(id, projectId, request.user!.sub, dto);
  }

  @Patch("projects/:projectId/status")
  @RequirePermissions("projects:manage")
  @ApiOperation({ summary: "Register a project or place it on hold" })
  updateStatus(@Param("institutionId", ParseUUIDPipe) id: string, @Param("projectId", ParseUUIDPipe) projectId: string, @Req() request: AuthenticatedRequest, @Body() dto: UpdateProjectStatusDto) {
    return this.projects.updateProjectStatus(id, projectId, request.user!.sub, dto);
  }
}
