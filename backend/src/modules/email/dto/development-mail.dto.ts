import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsEmail, IsOptional, MaxLength } from 'class-validator';

export class DevelopmentMailQueryDto {
  @ApiPropertyOptional({ example: 'user@example.com' })
  @IsOptional()
  @IsEmail()
  @MaxLength(255)
  email?: string;
}

export class DevelopmentMailResponseDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ example: 'user@example.com' })
  to!: string;

  @ApiProperty({ example: 'Ada Lovelace' })
  userName!: string;

  @ApiProperty({ example: 'http://localhost:3000/reset-password?token=...' })
  resetUrl!: string;

  @ApiProperty({ example: '2026-11-27T12:00:00.000Z' })
  expiresAt!: string;

  @ApiProperty({ example: '2026-11-27T11:55:00.000Z' })
  sentAt!: string;
}
