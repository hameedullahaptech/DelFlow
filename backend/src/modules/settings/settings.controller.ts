import { Body, Controller, Get, Patch } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiExtraModels,
  ApiForbiddenResponse,
  ApiOperation,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { ApiSuccessResponse } from '../../common/decorators/api-success-response.decorator';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { RequirePermissions } from '../../common/decorators/require-permissions.decorator';
import type { AuthenticatedUser } from '../../common/interfaces/authenticated-user.interface';
import { PERMISSION_KEYS } from '../permissions/permission.catalog';
import { SettingsResponseDto, UpdateSettingsDto } from './dto/settings.dto';
import { SettingsService } from './settings.service';

@ApiTags('Settings')
@ApiBearerAuth('access-token')
@ApiExtraModels(SettingsResponseDto, UpdateSettingsDto)
@ApiUnauthorizedResponse({ description: 'Authentication is required' })
@ApiForbiddenResponse({ description: 'A system settings permission is required' })
@ApiBadRequestResponse({ description: 'A setting key or value is invalid' })
@Controller('settings')
export class SettingsController {
  constructor(private readonly settings: SettingsService) {}

  @Get('me')
  @ApiOperation({
    summary: 'Get the current user settings',
    description: 'Only the authenticated user’s own rows are read.',
  })
  @ApiSuccessResponse(SettingsResponseDto, 'Current user settings')
  async getMe(@CurrentUser() user: AuthenticatedUser): Promise<SettingsResponseDto> {
    return { scope: 'user', settings: await this.settings.getUserSettings(user.id) };
  }

  @Patch('me')
  @ApiOperation({
    summary: 'Update the current user settings',
    description: 'Partial nested updates are validated against a typed server-side whitelist.',
  })
  @ApiSuccessResponse(SettingsResponseDto, 'Updated current user settings')
  async updateMe(
    @CurrentUser() user: AuthenticatedUser,
    @Body() body: UpdateSettingsDto,
  ): Promise<SettingsResponseDto> {
    return {
      scope: 'user',
      settings: await this.settings.updateUserSettings(user.id, body, user.id),
    };
  }

  @Get('system')
  @RequirePermissions(PERMISSION_KEYS.SETTINGS_READ)
  @ApiOperation({
    summary: 'Get system-wide settings',
    description: 'Requires settings:read and never returns user-scoped rows.',
  })
  @ApiSuccessResponse(SettingsResponseDto, 'System settings')
  async getSystem(): Promise<SettingsResponseDto> {
    return { scope: 'system', settings: await this.settings.getSystemSettings() };
  }

  @Patch('system')
  @RequirePermissions(PERMISSION_KEYS.SETTINGS_UPDATE)
  @ApiOperation({
    summary: 'Update system-wide settings',
    description: 'Requires settings:update and writes only system-scoped rows.',
  })
  @ApiSuccessResponse(SettingsResponseDto, 'Updated system settings')
  async updateSystem(
    @CurrentUser() user: AuthenticatedUser,
    @Body() body: UpdateSettingsDto,
  ): Promise<SettingsResponseDto> {
    return {
      scope: 'system',
      settings: await this.settings.updateSystemSettings(body, user.id),
    };
  }
}
