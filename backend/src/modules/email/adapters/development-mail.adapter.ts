import { Injectable } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { RedisService } from '../../redis/redis.service';
import type {
  DevelopmentMailMessage,
  MailAdapter,
  NotificationMessage,
  PasswordResetMessage,
} from '../mail-adapter.interface';

const DEV_MAIL_KEY = 'delflow:dev-mail:inbox';
const DEV_MAIL_LIMIT = 50;
const DEV_MAIL_TTL_SECONDS = 604_800;

@Injectable()
export class DevelopmentMailAdapter implements MailAdapter {
  readonly name = 'development-inbox';
  private readonly messages: DevelopmentMailMessage[] = [];

  constructor(private readonly redis?: RedisService) {}

  async sendPasswordReset(message: PasswordResetMessage): Promise<void> {
    const stored: DevelopmentMailMessage = {
      ...message,
      kind: 'password-reset',
      id: randomUUID(),
      sentAt: new Date().toISOString(),
    };

    if (this.redis) {
      await this.redis.listPush(
        DEV_MAIL_KEY,
        JSON.stringify(stored),
        DEV_MAIL_LIMIT,
        DEV_MAIL_TTL_SECONDS,
      );
      return;
    }

    this.messages.push(stored);
    if (this.messages.length > DEV_MAIL_LIMIT) this.messages.shift();
  }

  async sendNotification(message: NotificationMessage): Promise<void> {
    const stored: DevelopmentMailMessage = {
      ...message,
      id: randomUUID(),
      sentAt: new Date().toISOString(),
    };

    if (this.redis) {
      await this.redis.listPush(
        DEV_MAIL_KEY,
        JSON.stringify(stored),
        DEV_MAIL_LIMIT,
        DEV_MAIL_TTL_SECONDS,
      );
      return;
    }

    this.messages.push(stored);
    if (this.messages.length > DEV_MAIL_LIMIT) this.messages.shift();
  }

  /** In-memory read retained for unit tests; process-shared reads use latestAsync. */
  latest(email?: string): DevelopmentMailMessage | null {
    if (this.redis) return null;
    const matching = email
      ? this.messages.filter((message) => message.to.toLowerCase() === email.toLowerCase())
      : this.messages;
    return matching.at(-1) ?? null;
  }

  async latestAsync(email?: string): Promise<DevelopmentMailMessage | null> {
    if (!this.redis) return this.latest(email);

    const values = await this.redis.listRange(DEV_MAIL_KEY, 0, DEV_MAIL_LIMIT - 1);
    const messages = values
      .map((value): DevelopmentMailMessage | null => {
        try {
          return JSON.parse(value) as DevelopmentMailMessage;
        } catch {
          return null;
        }
      })
      .filter((message): message is DevelopmentMailMessage => message !== null);
    const matching = email
      ? messages.filter((message) => message.to.toLowerCase() === email.toLowerCase())
      : messages;
    return matching[0] ?? null;
  }

  all(): readonly DevelopmentMailMessage[] {
    if (this.redis) return [];
    return [...this.messages];
  }
}
