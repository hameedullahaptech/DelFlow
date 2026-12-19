import { Body, Controller, Get, HttpCode, HttpStatus, Post } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiConflictResponse,
  ApiOperation,
  ApiResponse,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { ApiSuccessResponse } from '../../common/decorators/api-success-response.decorator';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { Public } from '../../common/decorators/public.decorator';
import { RateLimit } from '../../common/decorators/rate-limit.decorator';
import type { AuthenticatedUser } from '../../common/interfaces/authenticated-user.interface';
import { UserResponseDto } from '../users/dto/user-response.dto';
import { UsersService } from '../users/users.service';
import type { SafeUser } from '../users/users.types';
import { AuthService, type AuthResult } from './auth.service';
import {
  AuthResponseDto,
  ForgotPasswordDto,
  LoginDto,
  LogoutDto,
  MessageResponseDto,
  RefreshDto,
  ResetPasswordDto,
} from './dto/auth.dto';

@ApiTags('Auth')
@ApiUnauthorizedResponse({ description: 'Invalid, expired or revoked credentials' })
@ApiBadRequestResponse({ description: 'Request validation failed' })
@ApiResponse({ status: 429, description: 'Rate limit exceeded' })
@Controller('auth')
export class AuthController {
  constructor(
    private readonly auth: AuthService,
    private readonly users: UsersService,
  ) {}

  @Post('login')
  @Public()
  @RateLimit(5, 60)
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Authenticate with email and password' })
  @ApiResponse({ status: 423, description: 'Account temporarily locked after repeated failures' })
  @ApiSuccessResponse(AuthResponseDto, 'Access and refresh tokens with current user')
  login(@Body() input: LoginDto): Promise<AuthResult> {
    return this.auth.login(input.email, input.password);
  }

  @Post('logout')
  @ApiBearerAuth('access-token')
  @RateLimit(20, 60)
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Revoke the current refresh token and blacklist the access token' })
  @ApiSuccessResponse(MessageResponseDto, 'Logout result')
  logout(
    @CurrentUser() user: AuthenticatedUser,
    @Body() input: LogoutDto,
  ): Promise<MessageResponseDto> {
    return this.auth
      .logout(user.id, user.tokenJti, user.tokenExpiresAt, input.refreshToken)
      .then(() => ({ message: 'Logged out successfully' }));
  }

  @Post('refresh')
  @Public()
  @RateLimit(20, 60)
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Rotate a single-use refresh token' })
  @ApiSuccessResponse(AuthResponseDto, 'Rotated tokens with current user')
  refresh(@Body() input: RefreshDto): Promise<AuthResult> {
    return this.auth.refresh(input.refreshToken);
  }

  @Post('forgot-password')
  @Public()
  @RateLimit(3, 300)
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Request a password reset link with a generic response' })
  @ApiSuccessResponse(MessageResponseDto, 'Generic password reset response')
  forgotPassword(@Body() input: ForgotPasswordDto): Promise<MessageResponseDto> {
    return this.auth.forgotPassword(input.email);
  }

  @Post('reset-password')
  @Public()
  @RateLimit(5, 300)
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Reset a password with a single-use reset token' })
  @ApiConflictResponse({ description: 'Reset token already used' })
  @ApiSuccessResponse(MessageResponseDto, 'Password reset result')
  async resetPassword(@Body() input: ResetPasswordDto): Promise<MessageResponseDto> {
    await this.auth.resetPassword(input.token, input.password, input.confirmPassword);
    return { message: 'Password reset successfully' };
  }

  @Get('me')
  @ApiBearerAuth('access-token')
  @ApiOperation({ summary: 'Get the authenticated user without requiring an RBAC permission' })
  @ApiSuccessResponse(UserResponseDto, 'Current authenticated user')
  me(@CurrentUser() user: AuthenticatedUser): Promise<SafeUser> {
    return this.users.getMe(user.id);
  }
}
