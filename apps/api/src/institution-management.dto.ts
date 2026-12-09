import { IsBoolean, IsDateString, IsEmail, IsEnum, IsInt, IsOptional, IsString, IsUUID, Matches, Max, MaxLength, Min, MinLength } from "class-validator";
import { InstitutionStatus, Qualification } from "@prisma/client";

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
}
