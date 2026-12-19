import {
  BadRequestException,
  HttpException,
  HttpStatus,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { createHash } from 'node:crypto';
import { compare, hash } from 'bcryptjs';
import { AppConfigService } from '../../config/app-config.service';
import { AuthAuditService } from '../../common/services/auth-audit.service';
import { ClockService } from '../../common/services/clock.service';
import { TokenService } from '../../common/services/token.service';
import { JsonLoggerService } from '../../common/utils/json-logger.service';
import { PrismaService } from '../../database/prisma/prisma.service';
import { EmailQueueService } from '../email/email-queue.service';
import { RedisService } from '../redis/redis.service';
import { UsersService } from '../users/users.service';
import type { SafeUser } from '../users/users.types';

export interface TokenPair {
  accessToken: string;
  refreshToken: string;
  expiresIn: number;
  tokenType: 'Bearer';
}

export interface AuthResult {
  tokens: TokenPair;
  user: SafeUser;
}

const normalizedHash = (email: string): string => createHash('sha256').update(email).digest('hex');

const loginKey = (email: string): string => `delflow:auth:login-failures:${normalizedHash(email)}`;

const lockKey = (email: string): string => `delflow:auth:login-lock:${normalizedHash(email)}`;

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly users: UsersService,
    private readonly tokens: TokenService,
    private readonly clock: ClockService,
    private readonly redis: RedisService,
    private readonly emailQueue: EmailQueueService,
    private readonly config: AppConfigService,
    private readonly logger: JsonLoggerService,
    private readonly audit: AuthAuditService,
  ) {}

  async login(email: string, password: string): Promise<AuthResult> {
    const normalized = email.trim().toLowerCase();
    if (await this.redis.get(lockKey(normalized))) {
      this.audit.record('auth.login.locked', { reason: 'temporary-lockout' });
      throw new HttpException('Account temporarily locked', HttpStatus.LOCKED);
    }

    const user = await this.users.findByEmailForAuth(normalized);
    const passwordValid = user !== null && (await compare(password, user.passwordHash));
    if (!user || !passwordValid || !user.isActive || user.deletedAt !== null) {
      await this.registerFailure(normalized);
      throw new UnauthorizedException('Invalid email or password');
    }

    await this.redis.delete(loginKey(normalized));
    await this.redis.delete(lockKey(normalized));
    await this.users.updateLastLogin(user.id);
    const issued = await this.issueTokens(user.id, user.email);
    this.audit.record('auth.login.success', { userId: user.id });
    return { ...issued, user: await this.users.getMe(user.id) };
  }

  async refresh(refreshToken: string): Promise<AuthResult> {
    const tokenHash = this.tokens.hashToken(refreshToken);
    const record = await this.prisma.refreshToken.findUnique({
      where: { tokenHash },
      include: {
        user: { select: { id: true, email: true, isActive: true, deletedAt: true } },
      },
    });
    if (!record) throw new UnauthorizedException('Invalid refresh token');

    if (record.revoked || record.expiresAt.getTime() <= this.clock.now()) {
      await this.revokeAllSessions(record.userId);
      this.audit.record('auth.refresh.replay', { userId: record.userId });
      throw new UnauthorizedException('Invalid refresh token');
    }

    const user = record.user;
    if (!user.isActive || user.deletedAt !== null) {
      throw new UnauthorizedException('Account is unavailable');
    }

    const rotated = await this.prisma.$transaction(async (tx) => {
      const claimed = await tx.refreshToken.updateMany({
        where: { id: record.id, revoked: false },
        data: { revoked: true },
      });
      if (claimed.count !== 1) return null;

      const replacement = this.tokens.createRefreshToken();
      await tx.refreshToken.create({
        data: {
          userId: user.id,
          tokenHash: this.tokens.hashToken(replacement),
          expiresAt: new Date(this.clock.now() + this.tokens.refreshTtlSeconds * 1000),
        },
      });
      const access = this.tokens.issueAccessToken(user);
      return { replacement, access };
    });

    if (!rotated) {
      await this.revokeAllSessions(user.id);
      this.audit.record('auth.refresh.replay', { userId: user.id });
      throw new UnauthorizedException('Refresh token has already been used');
    }

    this.audit.record('auth.refresh.success', { userId: user.id });
    return {
      tokens: {
        accessToken: rotated.access.token,
        refreshToken: rotated.replacement,
        expiresIn: this.tokens.accessTtlSeconds,
        tokenType: 'Bearer',
      },
      user: await this.users.getMe(user.id),
    };
  }

  async logout(
    userId: string,
    jti: string,
    expiresAt: number,
    refreshToken: string,
  ): Promise<void> {
    await this.prisma.refreshToken.updateMany({
      where: { tokenHash: this.tokens.hashToken(refreshToken), revoked: false },
      data: { revoked: true },
    });
    const ttlSeconds = Math.max(1, expiresAt - Math.floor(this.clock.now() / 1000));
    await this.redis.set(`delflow:auth:blacklist:${jti}`, 'revoked', ttlSeconds);
    this.audit.record('auth.logout', { actorId: userId, reason: 'explicit-logout' });
  }

  async forgotPassword(email: string): Promise<{ message: string }> {
    const generic = { message: 'If an account exists, a password reset link has been sent.' };
    const normalized = email.trim().toLowerCase();
    const user = await this.prisma.user.findFirst({
      where: { email: normalized, deletedAt: null, isActive: true },
      select: { id: true, email: true, firstName: true, lastName: true },
    });
    if (!user) return generic;

    const token = this.tokens.createResetToken();
    const expiresAt = new Date(this.clock.now() + this.config.auth.passwordResetTtlSeconds * 1000);
    await this.prisma.passwordResetToken.create({
      data: { userId: user.id, tokenHash: this.tokens.hashToken(token), expiresAt },
    });

    try {
      await this.emailQueue.enqueuePasswordReset({
        to: user.email,
        userName: `${user.firstName} ${user.lastName}`.trim(),
        resetUrl: `${this.config.app.frontendUrl.replace(/\/$/, '')}/reset-password?token=${token}`,
        expiresAt: expiresAt.toISOString(),
      });
    } catch {
      // Keep the response generic even if queueing fails; the token remains
      // persisted and delivery failure is observable through worker logs.
      this.logger.warn('Password reset email could not be queued', AuthService.name);
    }

    this.audit.record('auth.password_reset.requested', { userId: user.id });
    return generic;
  }

  async resetPassword(token: string, password: string, confirmPassword?: string): Promise<void> {
    if (confirmPassword !== undefined && confirmPassword !== password) {
      throw new BadRequestException('Passwords do not match');
    }

    const tokenHash = this.tokens.hashToken(token);
    const record = await this.prisma.passwordResetToken.findUnique({
      where: { tokenHash },
      select: { id: true, userId: true, used: true, expiresAt: true },
    });
    if (!record || record.used || record.expiresAt.getTime() <= this.clock.now()) {
      throw new BadRequestException('Invalid or expired reset token');
    }

    const passwordHash = await hash(password, this.config.auth.bcryptRounds);
    const claimed = await this.prisma.$transaction(async (tx) => {
      const updated = await tx.passwordResetToken.updateMany({
        where: {
          id: record.id,
          used: false,
          expiresAt: { gt: this.clock.date() },
        },
        data: { used: true },
      });
      if (updated.count !== 1) return false;

      await tx.user.update({ where: { id: record.userId }, data: { passwordHash } });
      await tx.refreshToken.updateMany({
        where: { userId: record.userId, revoked: false },
        data: { revoked: true },
      });
      return true;
    });
    if (!claimed) throw new BadRequestException('Invalid or expired reset token');

    this.audit.record('auth.password_reset.completed', { userId: record.userId });
  }

  private async revokeAllSessions(userId: string): Promise<void> {
    await this.prisma.refreshToken.updateMany({
      where: { userId, revoked: false },
      data: { revoked: true },
    });
  }

  private async registerFailure(normalizedEmail: string): Promise<void> {
    const count = await this.redis.incrementWithExpiry(
      loginKey(normalizedEmail),
      this.config.auth.loginLockoutSeconds,
    );
    if (count >= this.config.auth.loginFailureLimit) {
      await this.redis.set(
        lockKey(normalizedEmail),
        'locked',
        this.config.auth.loginLockoutSeconds,
      );
    }
    this.audit.record('auth.login.failure', { reason: 'invalid-credentials' });
  }

  private async issueTokens(userId: string, email: string): Promise<Omit<AuthResult, 'user'>> {
    const access = this.tokens.issueAccessToken({ id: userId, email });
    const refreshToken = this.tokens.createRefreshToken();
    await this.prisma.refreshToken.create({
      data: {
        userId,
        tokenHash: this.tokens.hashToken(refreshToken),
        expiresAt: new Date(this.clock.now() + this.tokens.refreshTtlSeconds * 1000),
      },
    });
    return {
      tokens: {
        accessToken: access.token,
        refreshToken,
        expiresIn: this.tokens.accessTtlSeconds,
        tokenType: 'Bearer',
      },
    };
  }
}
