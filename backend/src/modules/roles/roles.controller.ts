import { Body, Controller, Delete, Get, Param, ParseUUIDPipe, Patch, Post } from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiForbiddenResponse,
  ApiNotFoundResponse,
  ApiOperation,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { ApiSuccessResponse } from '../../common/decorators/api-success-response.decorator';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { RequirePermissions } from '../../common/decorators/require-permissions.decorator';
import type { AuthenticatedUser } from '../../common/interfaces/authenticated-user.interface';
import { PERMISSION_KEYS } from '../permissions/permission.catalog';
import { CreateRoleDto, RoleListResponseDto, RoleResponseDto, UpdateRoleDto } from './dto/role.dto';
import type { RoleListItem } from './roles.service';
import { RolesService } from './roles.service';

@ApiTags('Roles')
@ApiBearerAuth('access-token')
@ApiUnauthorizedResponse({ description: 'Authentication is required' })
@ApiForbiddenResponse({ description: 'Insufficient permissions' })
@Controller('roles')
export class RolesController {
  constructor(private readonly roles: RolesService) {}

  @Get()
  @RequirePermissions(PERMISSION_KEYS.ROLES_READ)
  @ApiOperation({ summary: 'List roles with permissions and assigned-user counts' })
  @ApiSuccessResponse(RoleListResponseDto, 'Roles')
  list(): Promise<{ items: RoleListItem[]; total: number }> {
    return this.roles.list();
  }

  @Post()
  @RequirePermissions(PERMISSION_KEYS.ROLES_CREATE)
  @ApiOperation({ summary: 'Create a custom role' })
  @ApiSuccessResponse(RoleResponseDto, 'Created role')
  create(
    @Body() input: CreateRoleDto,
    @CurrentUser() actor: AuthenticatedUser,
  ): Promise<RoleListItem> {
    return this.roles.create(input, actor.id);
  }

  @Patch(':id')
  @RequirePermissions(PERMISSION_KEYS.ROLES_UPDATE)
  @ApiOperation({ summary: 'Update a custom role and its permissions' })
  @ApiNotFoundResponse({ description: 'Role not found' })
  @ApiSuccessResponse(RoleResponseDto, 'Updated role')
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() input: UpdateRoleDto,
    @CurrentUser() actor: AuthenticatedUser,
  ): Promise<RoleListItem> {
    return this.roles.update(id, input, actor.id);
  }

  @Delete(':id')
  @RequirePermissions(PERMISSION_KEYS.ROLES_DELETE)
  @ApiOperation({ summary: 'Delete a custom role; system roles are protected' })
  @ApiSuccessResponse(RoleResponseDto, 'Deleted role')
  delete(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() actor: AuthenticatedUser,
  ): Promise<void> {
    return this.roles.delete(id, actor.id);
  }

  @Post(':id/assign/:userId')
  @RequirePermissions(PERMISSION_KEYS.ROLES_ASSIGN)
  @ApiOperation({ summary: 'Assign a role to a user' })
  @ApiSuccessResponse(RoleResponseDto, 'Role assigned')
  assign(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('userId', ParseUUIDPipe) userId: string,
    @CurrentUser() actor: AuthenticatedUser,
  ): Promise<void> {
    return this.roles.assign(id, userId, actor.id);
  }

  @Delete(':id/assign/:userId')
  @RequirePermissions(PERMISSION_KEYS.ROLES_ASSIGN)
  @ApiOperation({ summary: 'Remove a role from a user' })
  @ApiSuccessResponse(RoleResponseDto, 'Role removed')
  remove(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('userId', ParseUUIDPipe) userId: string,
    @CurrentUser() actor: AuthenticatedUser,
  ): Promise<void> {
    return this.roles.remove(id, userId, actor.id);
  }
}
