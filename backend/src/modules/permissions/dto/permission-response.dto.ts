import { ApiProperty } from '@nestjs/swagger';

export class PermissionResponseDto {
  @ApiProperty({ example: 'users:read' })
  key!: string;

  @ApiProperty({ example: 'View users and user profiles' })
  description!: string;

  @ApiProperty({ example: true })
  baseline!: boolean;
}
