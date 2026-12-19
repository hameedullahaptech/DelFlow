import type { CorrelationContextService } from '../src/common/services/correlation-context.service';
import type { JsonLoggerService } from '../src/common/utils/json-logger.service';
import type { AppConfigService } from '../src/config/app-config.service';
import { EmailQueueService } from '../src/modules/email/email-queue.service';
import { EmailService } from '../src/modules/email/email.service';
import type { DevelopmentMailAdapter } from '../src/modules/email/adapters/development-mail.adapter';
import type { SmtpMailAdapter } from '../src/modules/email/adapters/smtp-mail.adapter';
import type { QueueRegistryService } from '../src/queues/queue-registry.service';
import { QUEUE_NAMES } from '../src/queues/queue.constants';
import {
  commentMentionTemplate,
  escapeHtml,
  taskNotificationTemplate,
} from '../src/modules/email/templates/phase2-email.template';

describe('EmailQueueService', () => {
  it('queues task and mention jobs with correlation identifiers', async () => {
    const add = jest.fn(async (..._args: unknown[]) => undefined);
    const queues = { add } as unknown as QueueRegistryService;
    const correlation = {
      toJobHeaders: () => ({ requestId: 'request-1' }),
    } as unknown as CorrelationContextService;
    const service = new EmailQueueService(queues, correlation);

    await service.enqueueTaskNotification({
      to: 'user@example.com',
      userName: 'User',
      taskTitle: 'Task',
      projectName: 'Project',
      changeType: 'status',
      actorName: 'Actor',
    });
    await service.enqueueMention({
      to: 'user@example.com',
      userName: 'User',
      actorName: 'Actor',
      taskTitle: 'Task',
      projectName: 'Project',
      commentExcerpt: 'Hello',
    });
    await service.enqueuePasswordReset({
      to: 'user@example.com',
      userName: 'User',
      resetUrl: 'https://example.test/reset?token=abc',
      expiresAt: '2026-01-01T00:00:00.000Z',
    });

    expect(add).toHaveBeenCalledTimes(3);
    expect(add.mock.calls[0][0]).toBe(QUEUE_NAMES.EMAIL);
    expect(add.mock.calls[0][1]).toBe('task-notification');
    expect(add.mock.calls[0][2]).toMatchObject({ requestId: 'request-1', changeType: 'status' });
    expect(add.mock.calls[1][1]).toBe('comment-mention');
    expect(add.mock.calls[2][1]).toBe('password-reset');
  });
});

describe('Phase 2 email templates', () => {
  it('escapes user-controlled values', () => {
    expect(escapeHtml('<script>"x"</script>')).toBe('&lt;script&gt;&quot;x&quot;&lt;/script&gt;');
  });

  it('builds task and mention messages', () => {
    const task = taskNotificationTemplate({
      userName: 'User',
      actorName: 'Actor',
      taskTitle: 'Task',
      projectName: 'Project',
      changeType: 'assignee',
    });
    expect(task.subject).toContain('Task');
    expect(task.html).toContain('assigned you to');
    const mention = commentMentionTemplate({
      userName: 'User',
      actorName: 'Actor',
      taskTitle: 'Task',
      projectName: 'Project',
      commentExcerpt: '<b>Hello</b>',
    });
    expect(mention.text).toContain('mentioned you');
    expect(mention.html).toContain('&lt;b&gt;Hello&lt;/b&gt;');
  });
});

describe('EmailService phase 2 jobs', () => {
  function harness() {
    const sendNotification = jest.fn(async () => undefined);
    const adapter = {
      name: 'development-inbox',
      sendPasswordReset: jest.fn(async () => undefined),
      sendNotification,
    };
    const service = new EmailService(
      { smtp: {}, isProduction: false } as unknown as AppConfigService,
      adapter as unknown as SmtpMailAdapter,
      adapter as unknown as DevelopmentMailAdapter,
      { log: jest.fn(), warn: jest.fn() } as unknown as JsonLoggerService,
    );
    service.onModuleInit();
    return { service, adapter, sendNotification };
  }

  const taskPayload = {
    to: 'user@example.com',
    userName: 'User',
    taskTitle: 'Task',
    projectName: 'Project',
    changeType: 'status',
    actorName: 'Actor',
  };
  const mentionPayload = {
    to: 'user@example.com',
    userName: 'User',
    actorName: 'Actor',
    taskTitle: 'Task',
    projectName: 'Project',
    commentExcerpt: 'Hello',
  };

  it('validates and delivers task notification jobs', async () => {
    const h = harness();
    await h.service.processTaskNotificationJob(taskPayload);
    expect(h.sendNotification).toHaveBeenCalledWith(
      expect.objectContaining({ to: 'user@example.com', kind: 'task' }),
    );
    await expect(
      h.service.processTaskNotificationJob({ ...taskPayload, to: '' }),
    ).rejects.toHaveLength(1);
  });

  it('validates and delivers comment mention jobs', async () => {
    const h = harness();
    await h.service.processCommentMentionJob(mentionPayload);
    expect(h.sendNotification).toHaveBeenCalledWith(
      expect.objectContaining({ to: 'user@example.com', kind: 'mention' }),
    );
    await expect(
      h.service.processCommentMentionJob({ ...mentionPayload, to: '' }),
    ).rejects.toHaveLength(1);
  });
});
