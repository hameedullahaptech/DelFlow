import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export class DependencyHealthDto {
  @ApiProperty({ enum: ['up', 'down'], example: 'up' })
  status!: 'up' | 'down';

  @ApiProperty({ example: 3, description: 'Check duration in milliseconds' })
  responseTimeMs!: number;

  @ApiPropertyOptional({ example: 'Redis connection unavailable' })
  error?: string;
}

export class HealthResponseDto {
  @ApiProperty({ enum: ['ok', 'degraded'], example: 'ok' })
  status!: 'ok' | 'degraded';

  @ApiProperty({ example: 'DelFlow' })
  appName!: string;

  @ApiProperty({ example: 'development' })
  environment!: string;

  @ApiProperty({ example: '0.1.0' })
  version!: string;

  @ApiProperty({ example: 42 })
  uptimeSeconds!: number;

  @ApiProperty({ example: '2026-01-01T00:00:00.000Z' })
  timestamp!: string;

  @ApiProperty({ type: DependencyHealthDto })
  checks!: {
    database: DependencyHealthDto;
    redis: DependencyHealthDto;
    queue: DependencyHealthDto;
  };
}
