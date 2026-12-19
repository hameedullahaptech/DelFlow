import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
  ParseUUIDPipe,
  Query,
} from '@nestjs/common';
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
import { CreateUserDto } from './dto/create-user.dto';
import { ListUsersDto } from './dto/list-users.dto';
import { UpdateProfileDto } from './dto/update-profile.dto';
import { UpdateUserDto } from './dto/update-user.dto';
import { UserListResponseDto, UserResponseDto } from './dto/user-response.dto';
import type { SafeUser } from './users.types';
import { UsersService } from './users.service';

@ApiTags('Users')
@ApiBearerAuth('access-token')
@ApiUnauthorizedResponse({ description: 'Authentication is required' })
@ApiForbiddenResponse({ description: 'Insufficient permissions' })
@Controller('users')
export class UsersController {
  constructor(private readonly users: UsersService) {}

  @Get('me')
  @ApiOperation({ summary: 'Get the current authenticated user profile' })
  @ApiSuccessResponse(UserResponseDto, 'Current user profile')
  getMe(@CurrentUser() user: AuthenticatedUser): Promise<SafeUser> {
    return this.users.getMe(user.id);
  }

  @Patch('me')
  @ApiOperation({ summary: 'Update the current user profile' })
  @ApiSuccessResponse(UserResponseDto, 'Updated profile')
  updateMe(
    @CurrentUser() user: AuthenticatedUser,
    @Body() input: UpdateProfileDto,
  ): Promise<SafeUser> {
    return this.users.updateMe(user.id, input as unknown as Record<string, unknown>);
  }

  @Get()
  @RequirePermissions(PERMISSION_KEYS.USERS_READ)
  @ApiOperation({ summary: 'List users with pagination and filters' })
  @ApiSuccessResponse(UserListResponseDto, 'Paginated users')
  async list(@Query() query: ListUsersDto): Promise<UserListResponseDto> {
    const result = await this.users.list({
      page: query.page ?? 1,
      pageSize: query.pageSize ?? 20,
      search: query.search,
      isActive: query.isActive === undefined ? undefined : query.isActive === 'true',
    });
    return { ...result, page: query.page ?? 1, pageSize: query.pageSize ?? 20 };
  }

  @Get(':id')
  @RequirePermissions(PERMISSION_KEYS.USERS_READ)
  @ApiOperation({ summary: 'Get a user by identifier' })
  @ApiNotFoundResponse({ description: 'User not found' })
  @ApiSuccessResponse(UserResponseDto, 'User detail')
  findById(@Param('id', ParseUUIDPipe) id: string): Promise<SafeUser> {
    return this.users.findById(id);
  }

  @Post()
  @RequirePermissions(PERMISSION_KEYS.USERS_CREATE)
  @ApiOperation({ summary: 'Create a user with the member role' })
  @ApiSuccessResponse(UserResponseDto, 'Created user')
  create(@Body() input: CreateUserDto, @CurrentUser() actor: AuthenticatedUser): Promise<SafeUser> {
    return this.users.create(input, actor.id);
  }

  @Patch(':id')
  @RequirePermissions(PERMISSION_KEYS.USERS_UPDATE)
  @ApiOperation({ summary: 'Update a user' })
  @ApiSuccessResponse(UserResponseDto, 'Updated user')
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() input: UpdateUserDto,
    @CurrentUser() actor: AuthenticatedUser,
  ): Promise<SafeUser> {
    return this.users.update(id, input as unknown as Record<string, unknown>, actor.id);
  }

  @Post(':id/deactivate')
  @RequirePermissions(PERMISSION_KEYS.USERS_UPDATE)
  @ApiOperation({ summary: 'Deactivate a user' })
  @ApiSuccessResponse(UserResponseDto, 'Deactivated user')
  deactivate(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() actor: AuthenticatedUser,
  ): Promise<SafeUser> {
    return this.users.setActive(id, false, actor.id);
  }

  @Post(':id/reactivate')
  @RequirePermissions(PERMISSION_KEYS.USERS_UPDATE)
  @ApiOperation({ summary: 'Reactivate a user' })
  @ApiSuccessResponse(UserResponseDto, 'Reactivated user')
  reactivate(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() actor: AuthenticatedUser,
  ): Promise<SafeUser> {
    return this.users.setActive(id, true, actor.id);
  }

  @Delete(':id')
  @RequirePermissions(PERMISSION_KEYS.USERS_DELETE)
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Soft-delete a user' })
  softDelete(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() actor: AuthenticatedUser,
  ): Promise<void> {
    return this.users.softDelete(id, actor.id);
  }
}
