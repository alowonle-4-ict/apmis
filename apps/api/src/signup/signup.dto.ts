import { Transform } from "class-transformer";
import { IsEmail, IsIn, IsOptional, IsString, IsUUID, MaxLength, MinLength, ValidateIf } from "class-validator";

const trim = ({ value }: { value: unknown }) => typeof value === "string" ? value.trim() : value;

export class SignupDto {
  @IsIn(["STUDENT", "LECTURER"]) kind!: "STUDENT" | "LECTURER";
  @IsUUID() institutionId!: string;
  @Transform(trim) @IsString() @MinLength(2) @MaxLength(120) fullName!: string;
  @Transform(trim) @IsEmail() @MaxLength(254) email!: string;
  @IsString() @MinLength(12) @MaxLength(128) password!: string;
  @IsOptional() @Transform(trim) @IsString() @MaxLength(32) phoneNumber?: string;

  @ValidateIf((dto: SignupDto) => dto.kind === "STUDENT") @Transform(trim) @IsString() @MinLength(2) @MaxLength(80) matriculationNumber?: string;
  @ValidateIf((dto: SignupDto) => dto.kind === "STUDENT") @IsUUID() programmeId?: string;
  @ValidateIf((dto: SignupDto) => dto.kind === "STUDENT") @IsUUID() academicSessionId?: string;

  @IsOptional() @Transform(trim) @IsString() @MaxLength(80) employeeNumber?: string;
  @IsOptional() @Transform(trim) @IsString() @MaxLength(120) jobTitle?: string;
}

export class ApproveSignupDto {
  @IsOptional() @IsIn(["PRINCIPAL_SUPERVISOR", "CO_SUPERVISOR"]) supervisorRole?: "PRINCIPAL_SUPERVISOR" | "CO_SUPERVISOR";
}

export class RejectSignupDto {
  @IsOptional() @Transform(trim) @IsString() @MaxLength(500) note?: string;
}
