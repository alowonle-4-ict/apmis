import { Body, Controller, Get, Param, ParseUUIDPipe, Patch, Post, UseGuards } from "@nestjs/common";
import { ApiOperation, ApiTags } from "@nestjs/swagger";
import { AccessTokenGuard } from "./auth/access-token.guard";
import { PermissionGuard } from "./auth/permission.guard";
import { RequirePermissions } from "./auth/permissions";
import { CreateAcademicSessionDto, BulkDepartmentsDto, CreateDepartmentDto, CreateFacultyDto, CreateProgrammeDto, UpdateInstitutionSettingsDto } from "./institution-management.dto";
import { InstitutionManagementService } from "./institution-management.service";

@ApiTags("institution management")
@Controller("institutions/:institutionId")
@UseGuards(AccessTokenGuard, PermissionGuard)
export class InstitutionManagementController {
  constructor(private readonly service: InstitutionManagementService) {}

  @Get()
  @RequirePermissions("institution:read")
  @ApiOperation({ summary: "Read the tenant-scoped institution settings and subscription" })
  getInstitution(@Param("institutionId", ParseUUIDPipe) id: string) { return this.service.getInstitution(id); }

  @Get("structure")
  @RequirePermissions("academic-structure:read")
  @ApiOperation({ summary: "List faculties, departments, programmes, sessions and settings" })
  getStructure(@Param("institutionId", ParseUUIDPipe) id: string) { return this.service.getStructure(id); }

  @Post("faculties")
  @RequirePermissions("academic-structure:manage")
  @ApiOperation({ summary: "Create a faculty" })
  createFaculty(@Param("institutionId", ParseUUIDPipe) id: string, @Body() dto: CreateFacultyDto) { return this.service.createFaculty(id, dto); }

  @Post("departments")
  @RequirePermissions("academic-structure:manage")
  @ApiOperation({ summary: "Create a department under a faculty in this institution" })
  createDepartment(@Param("institutionId", ParseUUIDPipe) id: string, @Body() dto: CreateDepartmentDto) { return this.service.createDepartment(id, dto); }

  @Post("departments/bulk")
  @RequirePermissions("academic-structure:manage")
  @ApiOperation({ summary: "Create many departments from spreadsheet rows (faculty name or code, department name, code). All rows must be valid." })
  importDepartments(@Param("institutionId", ParseUUIDPipe) id: string, @Body() dto: BulkDepartmentsDto) { return this.service.importDepartments(id, dto); }

  @Post("programmes")
  @RequirePermissions("academic-structure:manage")
  @ApiOperation({ summary: "Create a programme under a department in this institution" })
  createProgramme(@Param("institutionId", ParseUUIDPipe) id: string, @Body() dto: CreateProgrammeDto) { return this.service.createProgramme(id, dto); }

  @Post("sessions")
  @RequirePermissions("academic-structure:manage")
  @ApiOperation({ summary: "Create an academic session and optionally make it current" })
  createAcademicSession(@Param("institutionId", ParseUUIDPipe) id: string, @Body() dto: CreateAcademicSessionDto) { return this.service.createAcademicSession(id, dto); }

  @Patch("settings")
  @RequirePermissions("institution:manage")
  @ApiOperation({ summary: "Update tenant academic-year, timezone and comparison settings" })
  updateSettings(@Param("institutionId", ParseUUIDPipe) id: string, @Body() dto: UpdateInstitutionSettingsDto) { return this.service.updateSettings(id, dto); }
}
