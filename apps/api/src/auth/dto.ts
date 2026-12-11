import { IsBoolean, IsEmail, IsOptional, IsString, Matches, MaxLength, MinLength } from "class-validator";

export class LoginDto {
  @IsEmail()
  @MaxLength(254)
  email!: string;

  @IsString()
  @MinLength(1)
  @MaxLength(128)
  password!: string;

  @IsOptional()
  @IsBoolean()
  rememberMe?: boolean;
}

export class GoogleLoginDto {
  @IsString()
  @MinLength(20)
  @MaxLength(4096)
  accessToken!: string;

  @IsOptional()
  @IsBoolean()
  rememberMe?: boolean;
}

export class BootstrapDto {
  @IsString()
  @MinLength(2)
  @MaxLength(160)
  institutionName!: string;

  @IsString()
  @Matches(/^[a-z0-9]+(?:-[a-z0-9]+)*$/)
  @MaxLength(70)
  institutionSlug!: string;

  @IsString()
  @MinLength(2)
  @MaxLength(120)
  fullName!: string;

  @IsEmail()
  @MaxLength(254)
  email!: string;

  @IsString()
  @MinLength(12)
  @MaxLength(128)
  password!: string;
}
