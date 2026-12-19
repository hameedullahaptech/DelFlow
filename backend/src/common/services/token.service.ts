import { Injectable } from '@nestjs/common';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import jwt, { type JwtPayload } from 'jsonwebtoken';
import { AppConfigService } from '../../config/app-config.service';

export interface AccessTokenClaims extends JwtPayload {
  sub: string;
  jti: string;
  email: string;
}

export interface AccessTokenResult {
  token: string;
  jti: string;
  expiresAt: number;
}

@Injectable()
export class TokenService {
  private readonly issuer = 'delflow';
  private readonly audience = 'delflow-api';

  constructor(private readonly config: AppConfigService) {}

  issueAccessToken(user: { id: string; email: string }): AccessTokenResult {
    const jti = randomUUID();
    const expiresIn = this.config.jwt.accessTtlSeconds;
    const token = jwt.sign({ sub: user.id, jti, email: user.email }, this.config.jwt.accessSecret, {
      algorithm: 'HS256',
      expiresIn,
      issuer: this.issuer,
      audience: this.audience,
    });
    return { token, jti, expiresAt: Math.floor(Date.now() / 1000) + expiresIn };
  }

  verifyAccessToken(token: string): AccessTokenClaims {
    const payload = jwt.verify(token, this.config.jwt.accessSecret, {
      algorithms: ['HS256'],
      issuer: this.issuer,
      audience: this.audience,
    });
    if (
      typeof payload === 'string' ||
      typeof payload.sub !== 'string' ||
      typeof payload.jti !== 'string' ||
      typeof payload.email !== 'string' ||
      typeof payload.exp !== 'number'
    ) {
      throw new Error('Malformed access token');
    }
    return payload as AccessTokenClaims;
  }

  decodeAccessToken(token: string): AccessTokenClaims | null {
    const payload = jwt.decode(token);
    if (
      payload === null ||
      typeof payload === 'string' ||
      typeof payload.sub !== 'string' ||
      typeof payload.jti !== 'string' ||
      typeof payload.exp !== 'number'
    ) {
      return null;
    }
    return payload as AccessTokenClaims;
  }

  createRefreshToken(): string {
    return randomBytes(32).toString('base64url');
  }

  createResetToken(): string {
    return randomUUID();
  }

  hashToken(token: string): string {
    return createHash('sha256').update(token).digest('hex');
  }

  get refreshTtlSeconds(): number {
    return this.config.jwt.refreshTtlSeconds;
  }

  get accessTtlSeconds(): number {
    return this.config.jwt.accessTtlSeconds;
  }
}
