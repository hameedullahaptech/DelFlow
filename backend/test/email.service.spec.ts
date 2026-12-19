import { ServiceUnavailableException } from '@nestjs/common';
import type { AppConfigService } from '../src/config/app-config.service';
import type { JsonLoggerService } from '../src/common/utils/json-logger.service';
import type { CorrelationContextService } from '../src/common/services/correlation-context.service';
import type { QueueRegistryService } from '../src/queues/queue-registry.service';
import type { RedisService } from '../src/modules/redis/redis.service';
import { QUEUE_NAMES } from '../src/queues/queue.constants';
import { EmailQueueService } from '../src/modules/email/email-queue.service';
import { EmailService } from '../src/modules/email/email.service';
import { DevelopmentMailAdapter } from '../src/modules/email/adapters/development-mail.adapter';
import { SmtpMailAdapter } from '../src/modules/email/adapters/smtp-mail.adapter';
import { passwordResetTemplate } from '../src/modules/email/templates/password-reset.template';
import type { PasswordResetMessage } from '../src/modules/email/mail-adapter.interface';

const MESSAGE: PasswordResetMessage = {
  to: 'user@example.com',
  userName: 'Ada Lovelace',
  resetUrl: 'https://app.example.com/reset-password?token=super-secret-token-123',
  expiresAt: '2026-11-27T12:00:00.000Z',
};

const configWith = (overrides: Record<string, unknown> = {}) =>
  ({
    smtp: { host: '', from: '' },
    isProduction: false,
    ...overrides,
  }) as unknown as AppConfigService;

function createHarness(overrides: Record<string, unknown> = {}) {
  const config = configWith(overrides);
  const smtpAdapter = {
    name: 'smtp',
    sendPasswordReset: jest.fn(async () => undefined),
  } as unknown as SmtpMailAdapter;
  const developmentAdapter = new DevelopmentMailAdapter();
  const sendSpy = jest.spyOn(developmentAdapter, 'sendPasswordReset');
  const logger = {
    log: jest.fn(),
    warn: jest.fn(),
    debug: jest.fn(),
  } as unknown as JsonLoggerService;
  const service = new EmailService(config, smtpAdapter, developmentAdapter, logger);
  return { service, config, smtpAdapter, developmentAdapter, sendSpy, logger };
}

describe('EmailService', () => {
  it('is uninitialized before module init', () => {
    expect(createHarness().service.providerName).toBe('uninitialized');
  });

  it('selects SMTP when a host and sender are configured', () => {
    const h = createHarness({ smtp: { host: 'smtp.example.com', from: 'no-reply@example.com' } });

    h.service.onModuleInit();

    expect(h.service.providerName).toBe('smtp');
    expect(h.logger.log).toHaveBeenCalledWith('Email provider configured: SMTP', 'EmailService');
    expect(h.logger.warn).not.toHaveBeenCalled();
  });

  it('simulates delivery in the development inbox when SMTP is not configured', () => {
    const h = createHarness();

    h.service.onModuleInit();

    expect(h.service.providerName).toBe('development-inbox');
    expect(h.logger.warn).toHaveBeenCalledWith(
      'SMTP is not configured; password reset delivery is simulated in the development inbox and was not sent',
      'EmailService',
    );
  });

  it('refuses to start in production without SMTP', () => {
    const h = createHarness({ isProduction: true });

    expect(() => h.service.onModuleInit()).toThrow(
      new Error('Production email provider is not configured'),
    );
    expect(h.logger.warn).not.toHaveBeenCalled();
  });

  it('validates and dispatches a job without exposing the reset token in logs', async () => {
    const h = createHarness({ smtp: { host: 'smtp.example.com', from: 'no-reply@example.com' } });
    h.service.onModuleInit();

    await h.service.processPasswordResetJob({ ...MESSAGE, requestId: 'request-1' });

    expect(h.smtpAdapter.sendPasswordReset).toHaveBeenCalledWith(MESSAGE);
    expect(h.logger.log).toHaveBeenCalledWith(
      'Password reset email prepared for user@example.com',
      'EmailService',
    );
    const allLogs = JSON.stringify([
      jest.mocked(h.logger.log).mock.calls,
      jest.mocked(h.logger.warn).mock.calls,
    ]);
    expect(allLogs).not.toContain('super-secret-token-123');
    expect(allLogs).not.toContain(MESSAGE.resetUrl);
  });

  it('prepares a Phase 3 notification email without claiming delivery', async () => {
    const h = createHarness();
    h.service.onModuleInit();
    const sendSpy = jest.spyOn(h.developmentAdapter, 'sendNotification');
    const payload = {
      to: 'user@example.com',
      userName: 'Ada Lovelace',
      type: 'task_assigned',
      title: 'Assigned to Report Q3',
      message: 'Phase Administrator assigned you to Report Q3.',
      actionUrl: '/projects/project-1/tasks/task-1',
    };

    await expect(h.service.processNotificationJob(payload)).resolves.toBeUndefined();

    expect(sendSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        to: 'user@example.com',
        kind: 'notification',
        subject: 'Task assignment: Assigned to Report Q3',
      }),
    );
    expect(h.logger.log).toHaveBeenCalledWith(
      'Notification email prepared for user@example.com',
      'EmailService',
    );
  });

  it('rejects an invalid Phase 3 notification job before preparing an email', async () => {
    const h = createHarness();
    h.service.onModuleInit();
    const sendSpy = jest.spyOn(h.developmentAdapter, 'sendNotification');

    const error = await h.service
      .processNotificationJob({ ...MESSAGE, type: 'not_allowed', actionUrl: 'https://evil.test' })
      .catch((reason: unknown) => reason);

    expect(Array.isArray(error)).toBe(true);
    expect(sendSpy).not.toHaveBeenCalled();
  });

  it('rejects empty Phase 3 notification-family job payloads', async () => {
    const h = createHarness();
    h.service.onModuleInit();
    const sendSpy = jest.spyOn(h.developmentAdapter, 'sendNotification');

    for (const error of await Promise.all(
      [
        h.service.processTaskNotificationJob(null),
        h.service.processCommentMentionJob(null),
        h.service.processNotificationJob(null),
      ].map((promise) => promise.catch((reason: unknown) => reason)),
    )) {
      expect(Array.isArray(error)).toBe(true);
    }
    expect(sendSpy).not.toHaveBeenCalled();
  });

  it('delegates development inbox reads to the adapter', async () => {
    const h = createHarness();
    h.service.onModuleInit();

    await h.service.processPasswordResetJob(MESSAGE);

    expect(h.service.developmentMessages()).toHaveLength(1);
    await expect(h.service.latestDevelopmentMessage('USER@EXAMPLE.COM')).resolves.toMatchObject({
      to: MESSAGE.to,
      userName: MESSAGE.userName,
    });
    await expect(h.service.latestDevelopmentMessage('other@example.com')).resolves.toBeNull();
    expect(jest.mocked(h.logger.log).mock.calls.toString()).not.toContain('super-secret-token-123');
  });

  it.each([
    ['invalid email', { ...MESSAGE, to: 'not-an-email' }, ['to']],
    ['invalid reset URL', { ...MESSAGE, resetUrl: 'not a url' }, ['resetUrl']],
    ['empty user name', { ...MESSAGE, userName: '' }, ['userName']],
    ['expiry that is not a string', { ...MESSAGE, expiresAt: 123 }, ['expiresAt']],
    ['extra token field', { ...MESSAGE, token: 'super-secret-token-123' }, ['token']],
  ])(
    'rejects a job with an %s',
    async (_label: string, payload: unknown, expectedFields: string[]) => {
      const h = createHarness();
      h.service.onModuleInit();
      h.sendSpy.mockClear();

      // class-validator rejects with an array of ValidationError objects.
      const error = await h.service
        .processPasswordResetJob(payload)
        .catch((reason: unknown) => reason);
      expect(Array.isArray(error)).toBe(true);
      expect((error as { property: string }[]).map((item) => item.property)).toEqual(
        expectedFields,
      );
      expect(h.sendSpy).not.toHaveBeenCalled();
    },
  );

  it('rejects an empty job payload', async () => {
    const h = createHarness();
    h.service.onModuleInit();

    const error = await h.service.processPasswordResetJob(null).catch((reason: unknown) => reason);
    expect(Array.isArray(error)).toBe(true);
    expect((error as unknown[]).length).toBeGreaterThanOrEqual(4);
    expect(h.sendSpy).not.toHaveBeenCalled();
  });
});

describe('DevelopmentMailAdapter', () => {
  it('simulates in-memory messages with ids and ISO timestamps', async () => {
    const adapter = new DevelopmentMailAdapter();

    await adapter.sendPasswordReset(MESSAGE);

    expect(adapter.name).toBe('development-inbox');
    const message = adapter.all()[0];
    expect(message).toMatchObject(MESSAGE);
    expect(message?.id).toMatch(/^[0-9a-f-]{36}$/i);
    expect(new Date(message?.sentAt ?? '').toISOString()).toBe(message?.sentAt);
  });

  it('returns a copy, filters by email case-insensitively and keeps at most 50 messages', async () => {
    const adapter = new DevelopmentMailAdapter();
    expect(adapter.latest()).toBeNull();

    for (let index = 0; index < 51; index += 1) {
      await adapter.sendPasswordReset({
        ...MESSAGE,
        to: index % 2 === 0 ? 'Ada@Example.com' : 'other@example.com',
      });
    }

    const messages = [...adapter.all()];
    expect(messages).toHaveLength(50);
    expect(messages[0]?.to).toBe('other@example.com');
    expect(adapter.latest('ada@example.com')?.to).toBe('Ada@Example.com');
    messages.pop();
    expect(adapter.all()).toHaveLength(50);
  });

  it('shares simulated messages through Redis when a client is available', async () => {
    const stored: string[] = [];
    const redis = {
      listPush: jest.fn(async (_key: string, value: string) => {
        stored.unshift(value);
      }),
      listRange: jest.fn(async () => stored.slice(0, 50)),
    } as unknown as RedisService;
    const adapter = new DevelopmentMailAdapter(redis);

    await adapter.sendPasswordReset(MESSAGE);

    expect(redis.listPush).toHaveBeenCalledWith(
      expect.any(String),
      expect.any(String),
      50,
      604_800,
    );
    await expect(adapter.latestAsync('USER@example.com')).resolves.toMatchObject(MESSAGE);
    await expect(adapter.latestAsync('other@example.com')).resolves.toBeNull();
    expect(adapter.all()).toEqual([]);
  });
});

describe('SmtpMailAdapter', () => {
  const config = configWith({
    smtp: {
      host: 'smtp.example.com',
      port: 465,
      user: 'smtp-user',
      password: 'smtp-password',
      from: 'DelFlow <no-reply@example.com>',
    },
  });

  function createAdapter() {
    const adapter = new SmtpMailAdapter(config);
    const transporter = (adapter as unknown as { transporter: { sendMail: jest.Mock } })
      .transporter;
    jest.spyOn(transporter, 'sendMail').mockResolvedValue({ messageId: 'sent-1' });
    return { adapter, transporter };
  }

  it('sends the templated message through nodemailer', async () => {
    const { adapter, transporter } = createAdapter();

    await adapter.sendPasswordReset(MESSAGE);

    expect(adapter.name).toBe('smtp');
    expect(transporter.sendMail).toHaveBeenCalledWith({
      from: 'DelFlow <no-reply@example.com>',
      to: MESSAGE.to,
      subject: 'Reset your DelFlow password',
      text: expect.stringContaining(MESSAGE.resetUrl),
      html: passwordResetTemplate(MESSAGE),
    });
  });

  it('maps delivery failures to a generic service-unavailable error', async () => {
    const { adapter, transporter } = createAdapter();
    transporter.sendMail.mockRejectedValue(new Error('SMTP credentials rejected'));

    await expect(adapter.sendPasswordReset(MESSAGE)).rejects.toThrow(
      new ServiceUnavailableException('Email delivery is temporarily unavailable'),
    );
  });
});

describe('passwordResetTemplate', () => {
  it('escapes the user name, URL and expiry before embedding them in HTML', () => {
    const html = passwordResetTemplate({
      ...MESSAGE,
      userName: `<script>alert("O'Neil & Co")</script>`,
      resetUrl: 'https://example.com/reset?token=abc&user="x"',
    });

    expect(html).toContain(
      'Hello &lt;script&gt;alert(&quot;O&#39;Neil &amp; Co&quot;)&lt;/script&gt;,',
    );
    expect(html).toContain('href="https://example.com/reset?token=abc&amp;user=&quot;x&quot;"');
    expect(html).not.toContain('<script>');
    expect(html).not.toContain("O'Neil & Co");
    expect(html).toContain('Reset your DelFlow password');
  });
});

describe('EmailQueueService', () => {
  it('adds a retryable job with the correlation id', async () => {
    const add = jest.fn(async () => 'job-1');
    const queues = { add } as unknown as QueueRegistryService;
    const correlation = {
      toJobHeaders: jest.fn(() => ({ requestId: 'request-1' })),
    } as unknown as CorrelationContextService;
    const service = new EmailQueueService(queues, correlation);

    await service.enqueuePasswordReset(MESSAGE);

    expect(add).toHaveBeenCalledWith(
      QUEUE_NAMES.EMAIL,
      'password-reset',
      { ...MESSAGE, requestId: 'request-1' },
      { attempts: 5, backoff: { type: 'exponential', delay: 2000 } },
    );
  });

  it('adds a job without a request id when no correlation is active', async () => {
    const add = jest.fn(async () => 'job-2');
    const queues = { add } as unknown as QueueRegistryService;
    const correlation = {
      toJobHeaders: jest.fn(() => ({})),
    } as unknown as CorrelationContextService;

    await new EmailQueueService(queues, correlation).enqueuePasswordReset(MESSAGE);

    expect(add).toHaveBeenCalledWith(
      QUEUE_NAMES.EMAIL,
      'password-reset',
      { ...MESSAGE, requestId: undefined },
      expect.any(Object),
    );
  });
});
