import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  ArrayNotEmpty,
  IsArray,
  IsBoolean,
  IsIn,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  MinLength,
} from 'class-validator';
import { ALL_PERMISSION_KEYS } from '../../permissions/permission.catalog';

export class CreateRoleDto {
  @ApiProperty({ example: 'project_viewer', minLength: 2, maxLength: 50 })
  @IsString()
  @MinLength(2)
  @MaxLength(50)
  @Matches(/^[a-z][a-z0-9_]*$/, {
    message: 'Role name must be lowercase snake_case starting with a letter',
  })
  name!: string;

  @ApiPropertyOptional({ example: 'Read-only future project access' })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  description?: string;

  @ApiProperty({ type: [String], example: ['users:read'] })
  @IsArray()
  @ArrayNotEmpty()
  @IsIn([...ALL_PERMISSION_KEYS], { each: true })
  permissionKeys!: string[];
}

export class UpdateRoleDto {
  @ApiPropertyOptional({ example: 'Read-only operations role' })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  description?: string;

  @ApiPropertyOptional({ type: [String], example: ['users:read', 'roles:read'] })
  @IsOptional()
  @IsArray()
  @ArrayNotEmpty()
  @IsIn([...ALL_PERMISSION_KEYS], { each: true })
  permissionKeys?: string[];
}

export class RoleResponseDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ example: 'super_admin' })
  name!: string;

  @ApiPropertyOptional()
  description!: string | null;

  @ApiProperty({ example: true })
  isSystem!: boolean;

  @ApiProperty({ type: [String] })
  permissions!: string[];

  @ApiProperty({ example: 2 })
  userCount!: number;

  @ApiProperty()
  createdAt!: Date;

  @ApiProperty()
  updatedAt!: Date;
}

export class RoleListResponseDto {
  @ApiProperty({ type: [RoleResponseDto] })
  items!: RoleResponseDto[];

  @ApiProperty({ example: 2 })
  total!: number;
}

export class RoleAssignmentDto {
  @ApiProperty({ format: 'uuid' })
  userId!: string;

  @ApiProperty({ format: 'uuid' })
  roleId!: string;

  @ApiProperty({ example: true })
  @IsBoolean()
  assigned!: boolean;
}
