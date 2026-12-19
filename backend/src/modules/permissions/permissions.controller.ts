import { Controller, Get } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { ApiSuccessResponse } from '../../common/decorators/api-success-response.decorator';
import { RequirePermissions } from '../../common/decorators/require-permissions.decorator';
import { PERMISSION_KEYS } from './permission.catalog';
import { PermissionResponseDto } from './dto/permission-response.dto';
import { PermissionsService } from './permissions.service';

@ApiTags('Permissions')
@ApiBearerAuth('access-token')
@Controller('permissions')
export class PermissionsController {
  constructor(private readonly permissions: PermissionsService) {}

  @Get()
  @RequirePermissions(PERMISSION_KEYS.ROLES_READ)
  @ApiOperation({ summary: 'List the centralized permission catalog' })
  @ApiSuccessResponse(PermissionResponseDto, 'Permission catalog')
  async list(): Promise<readonly PermissionResponseDto[]> {
    return this.permissions.list();
  }
}
