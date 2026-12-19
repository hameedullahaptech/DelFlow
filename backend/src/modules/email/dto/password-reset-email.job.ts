import { IsEmail, IsNotEmpty, IsOptional, IsString, IsUrl, MaxLength } from 'class-validator';

export class PasswordResetEmailJob {
  @IsEmail()
  @MaxLength(255)
  to!: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  userName!: string;

  @IsUrl({ require_tld: false })
  resetUrl!: string;

  @IsString()
  @IsNotEmpty()
  expiresAt!: string;

  @IsOptional()
  @IsString()
  @MaxLength(128)
  requestId?: string;
}
