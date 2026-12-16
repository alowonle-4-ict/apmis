import { Type } from "class-transformer";
import { ArrayMaxSize, ArrayMinSize, IsArray, ValidateNested, IsIn, IsBoolean, IsDateString, IsEmail, IsEnum, IsInt, IsOptional, IsString, IsUUID, Matches, Max, MaxLength, Min, MinLength } from "class-validator";
import { AssessmentKind, AssessmentRecommendation, DocumentKind, DocumentVersionStatus, InstitutionStatus, ProjectStatus, Qualification, Role } from "@prisma/client";

export class CreateInstitutionDto {
  @IsString() @MinLength(2) @MaxLength(160) name!: string;
  @IsString() @Matches(/^[a-z0-9]+(?:-[a-z0-9]+)*$/) @MaxLength(70) slug!: string;
  @IsString() @Matches(/^[A-Z]{2}$/) country!: string;
  @IsString() @Matches(/^[A-Z]{3}$/) currency!: string;
  @IsOptional() @IsUUID() planId?: string;
}

export class UpdateInstitutionStatusDto {
  @IsEnum(InstitutionStatus) status!: InstitutionStatus;
}

export class CreatePlanDto {
  @IsString() @Matches(/^[a-z0-9]+(?:-[a-z0-9]+)*$/) @MaxLength(50) code!: string;
  @IsString() @MinLength(2) @MaxLength(100) name!: string;
  @IsOptional() @IsString() @MaxLength(500) description?: string;
  @IsInt() @Min(0) @Max(2_000_000_000) monthlyPriceMinor!: number;
  @IsString() @Matches(/^[A-Z]{3}$/) currency!: string;
  @IsInt() @Min(1) @Max(1_000_000) maxUsers!: number;
  @IsInt() @Min(0) @Max(100_000_000) maxProjects!: number;
  @IsInt() @Min(1) @Max(1_000_000) storageLimitGb!: number;
}

export class UpdatePlanDto {
  @IsOptional() @IsString() @MinLength(2) @MaxLength(100) name?: string;
  @IsOptional() @IsString() @MaxLength(500) description?: string;
  @IsOptional() @IsInt() @Min(0) @Max(2_000_000_000) monthlyPriceMinor?: number;
  @IsOptional() @IsString() @Matches(/^[A-Z]{3}$/) currency?: string;
  @IsOptional() @IsInt() @Min(1) @Max(1_000_000) maxUsers?: number;
  @IsOptional() @IsInt() @Min(0) @Max(100_000_000) maxProjects?: number;
  @IsOptional() @IsInt() @Min(1) @Max(1_000_000) storageLimitGb?: number;
  @IsOptional() @IsBoolean() active?: boolean;
}

export class AssignSubscriptionDto {
  @IsUUID() planId!: string;
  @IsOptional() @IsDateString() startsAt?: string;
  @IsOptional() @IsDateString() endsAt?: string;
}

export class LinkInstitutionAdminDto {
  @IsEmail() @MaxLength(254) email!: string;
}

export class InviteInstitutionMemberDto extends LinkInstitutionAdminDto {
  @IsEnum(Role) role!: Role;
}

export class AcceptInstitutionInvitationDto {
  @IsString() @MinLength(32) @MaxLength(64) token!: string;
  @IsString() @MinLength(2) @MaxLength(120) fullName!: string;
  @IsString() @MinLength(12) @MaxLength(128) password!: string;
}

export class PreviewInstitutionInvitationDto {
  @IsString() @MinLength(32) @MaxLength(64) token!: string;
}

export class CreateFacultyDto {
  @IsString() @MinLength(2) @MaxLength(120) name!: string;
  @IsString() @Matches(/^[A-Za-z0-9_-]{2,32}$/) code!: string;
}

export class CreateDepartmentDto extends CreateFacultyDto {
  @IsString() facultyId!: string;
}

export class BulkDepartmentRowDto {
  @IsInt() @Min(1) @Max(100_000) row!: number;
  @IsString() @MaxLength(160) faculty!: string;
  @IsOptional() @IsString() @MaxLength(64) facultyCode?: string;
  @IsString() @MaxLength(200) name!: string;
  @IsString() @MaxLength(64) code!: string;
}

export class BulkDepartmentsDto {
  @IsArray() @ArrayMinSize(1) @ArrayMaxSize(500) @ValidateNested({ each: true }) @Type(() => BulkDepartmentRowDto) rows!: BulkDepartmentRowDto[];
  /** true: only check the rows and report what would happen. */
  @IsOptional() @IsBoolean() dryRun?: boolean;
}

export class BulkInstitutionRowDto {
  @IsInt() @Min(1) @Max(100_000) row!: number;
  @IsString() @MaxLength(200) name!: string;
  @IsOptional() @IsString() @MaxLength(100) slug?: string;
  @IsOptional() @IsString() @MaxLength(10) country?: string;
  @IsOptional() @IsString() @MaxLength(10) currency?: string;
  @IsOptional() @IsString() @MaxLength(120) plan?: string;
  @IsOptional() @IsString() @MaxLength(300) adminEmail?: string;
  @IsOptional() @IsString() @MaxLength(20) status?: string;
}

export class BulkInstitutionsDto {
  @IsArray() @ArrayMinSize(1) @ArrayMaxSize(200) @ValidateNested({ each: true }) @Type(() => BulkInstitutionRowDto) rows!: BulkInstitutionRowDto[];
  /** true: only check the rows and report what would happen. */
  @IsOptional() @IsBoolean() dryRun?: boolean;
}

export class CreateProgrammeDto {
  @IsString() @MinLength(2) @MaxLength(120) name!: string;
  @IsString() @Matches(/^[A-Za-z0-9_-]{2,32}$/) code!: string;
  @IsUUID() departmentId!: string;
  @IsEnum(Qualification) qualification!: Qualification;
}

export class CreateAcademicSessionDto {
  @IsString() @MinLength(3) @MaxLength(40) name!: string;
  @IsDateString() startsOn!: string;
  @IsDateString() endsOn!: string;
  @IsOptional() @IsBoolean() isCurrent?: boolean;
}

export class UpdateInstitutionSettingsDto {
  @IsOptional() @IsInt() @Min(1) @Max(12) academicYearStartMonth?: number;
  @IsOptional() @IsString() @MinLength(3) @MaxLength(80) timezone?: string;
  @IsOptional() @IsBoolean() allowCrossInstitutionComparison?: boolean;
  @IsOptional() @IsInt() @Min(20) @Max(95) similarityThresholdPercent?: number;
}

export class CreateStudentProfileDto {
  @IsEmail() @MaxLength(254) email!: string;
  @IsString() @MinLength(2) @MaxLength(80) matriculationNumber!: string;
  @IsUUID() programmeId!: string;
  @IsUUID() academicSessionId!: string;
  @IsOptional() @IsString() @MaxLength(32) phoneNumber?: string;
}

export class CreateSupervisorProfileDto {
  @IsEmail() @MaxLength(254) email!: string;
  @IsOptional() @IsString() @MaxLength(80) employeeNumber?: string;
  @IsOptional() @IsString() @MaxLength(120) jobTitle?: string;
}

export class CreateProjectDto {
  @IsUUID() studentProfileId!: string;
  @IsString() @MinLength(5) @MaxLength(500) title!: string;
  @IsString() @MinLength(10) @MaxLength(10_000) researchAim!: string;
  @IsString() @MinLength(10) @MaxLength(20_000) problemStatement!: string;
  @IsString() @MinLength(5) @MaxLength(10_000) generalObjective!: string;
  @IsArray() @ArrayMinSize(1) @ArrayMaxSize(30) @IsString({ each: true }) @MaxLength(2_000, { each: true }) specificObjectives!: string[];
  @IsOptional() @IsArray() @ArrayMaxSize(30) @IsString({ each: true }) @MaxLength(2_000, { each: true }) researchQuestions?: string[];
  @IsOptional() @IsString() @MaxLength(20_000) abstract?: string;
  @IsOptional() @IsString() @MaxLength(10_000) researchScope?: string;
  @IsOptional() @IsString() @MaxLength(20_000) methodology?: string;
}

export class UpdateProjectDto {
  @IsOptional() @IsString() @MinLength(5) @MaxLength(500) title?: string;
  @IsOptional() @IsString() @MinLength(10) @MaxLength(10_000) researchAim?: string;
  @IsOptional() @IsString() @MinLength(10) @MaxLength(20_000) problemStatement?: string;
  @IsOptional() @IsString() @MinLength(5) @MaxLength(10_000) generalObjective?: string;
  @IsOptional() @IsArray() @ArrayMinSize(1) @ArrayMaxSize(30) @IsString({ each: true }) @MaxLength(2_000, { each: true }) specificObjectives?: string[];
  @IsOptional() @IsArray() @ArrayMaxSize(30) @IsString({ each: true }) @MaxLength(2_000, { each: true }) researchQuestions?: string[];
  @IsOptional() @IsString() @MaxLength(20_000) abstract?: string;
  @IsOptional() @IsString() @MaxLength(10_000) researchScope?: string;
  @IsOptional() @IsString() @MaxLength(20_000) methodology?: string;
}

export class AssignProjectSupervisorDto {
  @IsUUID() supervisorProfileId!: string;
  @IsBoolean() isPrincipal!: boolean;
}

export class UpdateProjectStatusDto {
  @IsEnum(ProjectStatus) status!: ProjectStatus;
  @IsOptional() @IsString() @MinLength(20) @MaxLength(2_000) overrideReason?: string;
}

export class CreateProjectDocumentDto {
  @IsEnum(DocumentKind) kind!: DocumentKind;
  @IsString() @MinLength(2) @MaxLength(200) title!: string;
  @IsOptional() @IsString() @MaxLength(2_000) note?: string;
}

export class AddDocumentVersionDto {
  @IsOptional() @IsString() @MaxLength(2_000) note?: string;
}

export class ReviewDocumentVersionDto {
  @IsEnum(DocumentVersionStatus) status!: DocumentVersionStatus;
  @IsOptional() @IsString() @MaxLength(4_000) reviewNote?: string;
}

export class CreateGuidelineDto {
  @IsString() @MinLength(3) @MaxLength(200) title!: string;
  @IsString() @MinLength(10) @MaxLength(20_000) body!: string;
  @IsOptional() @IsEnum(Qualification) qualification?: Qualification;
  @IsOptional() @IsBoolean() isRequired?: boolean;
}

export class UpdateGuidelineDto {
  @IsOptional() @IsString() @MinLength(3) @MaxLength(200) title?: string;
  @IsOptional() @IsString() @MinLength(10) @MaxLength(20_000) body?: string;
  @IsOptional() @IsEnum(Qualification) qualification?: Qualification | null;
  @IsOptional() @IsBoolean() isRequired?: boolean;
  @IsOptional() @IsBoolean() isActive?: boolean;
}

export class CheckSimilarityDto {
  @IsString() @MinLength(5) @MaxLength(500) title!: string;
  @IsOptional() @IsString() @MaxLength(10_000) researchAim?: string;
  @IsOptional() @IsString() @MaxLength(20_000) problemStatement?: string;
  @IsOptional() @IsString() @MaxLength(10_000) generalObjective?: string;
  @IsOptional() @IsArray() @ArrayMaxSize(30) @IsString({ each: true }) @MaxLength(2_000, { each: true }) specificObjectives?: string[];
  @IsOptional() @IsUUID() excludeProjectId?: string;
}

const CURRENCIES = ["NGN", "GHS", "KES", "ZAR", "USD"];

export class CreateFeeItemDto {
  @Matches(/^[A-Za-z0-9_-]{2,32}$/) code!: string;
  @IsString() @MinLength(2) @MaxLength(160) name!: string;
  /** Amount in minor units (kobo, pesewas, cents). */
  @IsInt() @Min(100) @Max(1_000_000_000) amountMinor!: number;
  @IsIn(CURRENCIES) currency!: string;
  @IsOptional() @IsEnum(Qualification) qualification?: Qualification;
}

export class UpdateFeeItemDto {
  @IsOptional() @IsString() @MinLength(2) @MaxLength(160) name?: string;
  @IsOptional() @IsInt() @Min(100) @Max(1_000_000_000) amountMinor?: number;
  @IsOptional() @IsBoolean() isActive?: boolean;
}

export class IssueInvoiceDto {
  @IsUUID() studentProfileId!: string;
  @IsUUID() academicSessionId!: string;
  @IsArray() @ArrayMinSize(1) @ArrayMaxSize(20) @IsUUID("all", { each: true }) feeItemIds!: string[];
  @Matches(/^\d{4}-\d{2}-\d{2}$/) dueDate!: string;
  @IsOptional() @IsString() @MaxLength(1_000) note?: string;
}

export class InitiatePaymentDto {
  @IsOptional() @IsInt() @Min(1) @Max(2_000_000_000) amountMinor?: number;
}

export class VerifyPaymentDto {
  @Matches(/^APM-[0-9a-f-]{36}$/) reference!: string;
}

export class RecordManualPaymentDto {
  @IsInt() @Min(1) @Max(2_000_000_000) amountMinor!: number;
  @Matches(/^[A-Za-z0-9_-]{4,60}$/) reference!: string;
  @IsString() @MinLength(5) @MaxLength(1_000) note!: string;
}

export class AssignAssessorDto {
  @IsUUID() userId!: string;
  @IsEnum(AssessmentKind) kind!: AssessmentKind;
}

export class SubmitAssessmentReportDto {
  @IsInt() @Min(0) @Max(100) score!: number;
  @IsEnum(AssessmentRecommendation) recommendation!: AssessmentRecommendation;
  @IsString() @MinLength(20) @MaxLength(20_000) comments!: string;
}

export const ASSESSMENT_STAGE_ACTIONS = ["START_INTERNAL", "START_EXTERNAL", "COMPLETE", "RETURN_FOR_CORRECTIONS"] as const;
export type AssessmentStageAction = typeof ASSESSMENT_STAGE_ACTIONS[number];

export class AdvanceAssessmentStageDto {
  @IsIn(ASSESSMENT_STAGE_ACTIONS) action!: AssessmentStageAction;
  @IsOptional() @IsString() @MinLength(20) @MaxLength(4_000) note?: string;
}
