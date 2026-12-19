import {
  ForbiddenException,
  InternalServerErrorException,
  NotFoundException,
  ServiceUnavailableException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { ProjectRole, ProjectStatus } from '@prisma/client';
import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';
import { mkdtemp, readFile, rm, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { CorrelationContextService } from '../src/common/services/correlation-context.service';
import { Phase2AuditService } from '../src/common/services/phase2-audit.service';
import type { JsonLoggerService } from '../src/common/utils/json-logger.service';
import type { AppConfigService } from '../src/config/app-config.service';
import type { PrismaService } from '../src/database/prisma/prisma.service';
import {
  AttachmentMimeService,
  MAX_ATTACHMENT_BYTES,
} from '../src/modules/attachments/attachment-mime.service';
import { StorageService } from '../src/modules/attachments/storage.service';
import { CommentSanitizerService } from '../src/modules/comments/comment-sanitizer.service';
import { ProjectAccessService } from '../src/modules/projects/project-access.service';
import { ProjectPolicyService } from '../src/modules/projects/project-policy.service';
import { CreateProjectDto, UpdateProjectDto } from '../src/modules/projects/dto/project.dto';

const PROJECT_ID = '11111111-1111-4111-8111-111111111111';
const USER_ID = '22222222-2222-4222-8222-222222222222';

describe('ProjectPolicyService', () => {
  const policy = new ProjectPolicyService();

  it('enforces project membership and archived write restrictions', () => {
    expect(() => policy.assertMember(undefined)).toThrow(ForbiddenException);
    expect(() => policy.assertMember(ProjectRole.viewer)).not.toThrow();
    expect(() => policy.assertActive(true)).not.toThrow();
    expect(() => policy.assertActive(false)).toThrow(ForbiddenException);
    expect(() => policy.assertWritable(ProjectStatus.archived, ProjectRole.owner)).not.toThrow();
    expect(() => policy.assertWritable(ProjectStatus.archived, ProjectRole.manager)).toThrow(
      ForbiddenException,
    );
  });

  it('restricts project mutation to owners and managers', () => {
    expect(() =>
      policy.assertCanUpdateProject(ProjectRole.manager, ProjectStatus.active),
    ).not.toThrow();
    expect(() =>
      policy.assertCanUpdateProject(ProjectRole.contributor, ProjectStatus.active),
    ).toThrow(ForbiddenException);
    expect(() =>
      policy.assertCanDeleteProject(ProjectRole.manager, ProjectStatus.active),
    ).not.toThrow();
    expect(() =>
      policy.assertCanDeleteProject(ProjectRole.owner, ProjectStatus.archived),
    ).not.toThrow();
    expect(() =>
      policy.assertCanDeleteProject(ProjectRole.manager, ProjectStatus.archived),
    ).toThrow(ForbiddenException);
    expect(() => policy.assertCanDeleteProject(ProjectRole.viewer, ProjectStatus.active)).toThrow(
      ForbiddenException,
    );
  });

  it('restricts privileged member operations and preserves the final owner', () => {
    expect(() =>
      policy.assertCanAddMember(ProjectRole.manager, ProjectRole.contributor),
    ).not.toThrow();
    expect(() => policy.assertCanAddMember(ProjectRole.manager, ProjectRole.owner)).toThrow(
      ForbiddenException,
    );
    expect(() => policy.assertCanAddMember(ProjectRole.owner, ProjectRole.manager)).not.toThrow();
    expect(() => policy.assertCanChangeMemberRole(ProjectRole.owner)).not.toThrow();
    expect(() => policy.assertCanChangeMemberRole(ProjectRole.manager)).toThrow(ForbiddenException);
    expect(() => policy.assertCanRemoveMember(ProjectRole.owner, ProjectRole.owner, 1)).toThrow(
      ForbiddenException,
    );
    expect(() =>
      policy.assertCanRemoveMember(ProjectRole.owner, ProjectRole.owner, 2),
    ).not.toThrow();
    expect(() => policy.assertCanRemoveMember(ProjectRole.manager, ProjectRole.manager, 2)).toThrow(
      ForbiddenException,
    );
    expect(() => policy.assertLastOwnerPreserved(ProjectRole.owner, ProjectRole.viewer, 1)).toThrow(
      ForbiddenException,
    );
  });

  it('maps actions to project roles', () => {
    expect(policy.can(ProjectRole.viewer, 'project.read')).toBe(true);
    expect(policy.can(ProjectRole.viewer, 'task.create')).toBe(false);
    expect(policy.can(ProjectRole.contributor, 'task.update')).toBe(true);
    expect(policy.can(ProjectRole.contributor, 'task.delete')).toBe(true);
    expect(policy.can(ProjectRole.viewer, 'comment.delete')).toBe(true);
    expect(() => policy.assertCan(ProjectRole.viewer, 'task.create')).toThrow(ForbiddenException);
  });

  it('applies creator, author and uploader exceptions', () => {
    expect(() =>
      policy.assertCanEditTask(ProjectRole.contributor, ProjectStatus.active, true),
    ).not.toThrow();
    expect(() =>
      policy.assertCanDeleteTask(ProjectRole.contributor, ProjectStatus.active, true),
    ).not.toThrow();
    expect(() =>
      policy.assertCanDeleteTask(ProjectRole.contributor, ProjectStatus.active, false),
    ).toThrow(ForbiddenException);
    expect(() =>
      policy.assertCanDeleteTask(ProjectRole.contributor, ProjectStatus.archived, true),
    ).toThrow(ForbiddenException);
    expect(() =>
      policy.assertCanDeleteTask(ProjectRole.owner, ProjectStatus.archived, false),
    ).not.toThrow();
    expect(() =>
      policy.assertCanEditComment(ProjectRole.contributor, ProjectStatus.active, true, true),
    ).not.toThrow();
    expect(() =>
      policy.assertCanEditComment(ProjectRole.contributor, ProjectStatus.active, true, false),
    ).toThrow(ForbiddenException);
    expect(() =>
      policy.assertCanDeleteComment(ProjectRole.viewer, ProjectStatus.active, false, false),
    ).toThrow(ForbiddenException);
    expect(() =>
      policy.assertCanDeleteComment(ProjectRole.owner, ProjectStatus.active, false, false),
    ).not.toThrow();
    expect(() =>
      policy.assertCanDeleteAttachment(ProjectRole.contributor, ProjectStatus.active, true),
    ).not.toThrow();
    expect(() =>
      policy.assertCanDeleteAttachment(ProjectRole.viewer, ProjectStatus.active, false),
    ).toThrow(ForbiddenException);
  });
});

describe('Project DTO validation', () => {
  it('enforces the SRS 2000-character project description limit', () => {
    const create = plainToInstance(CreateProjectDto, {
      name: 'Project',
      description: 'x'.repeat(2000),
    });
    expect(validateSync(create)).toEqual([]);

    const tooLongCreate = plainToInstance(CreateProjectDto, {
      name: 'Project',
      description: 'x'.repeat(2001),
    });
    expect(validateSync(tooLongCreate)).toHaveLength(1);

    const update = plainToInstance(UpdateProjectDto, {
      description: 'x'.repeat(2000),
    });
    expect(validateSync(update)).toEqual([]);

    const tooLongUpdate = plainToInstance(UpdateProjectDto, {
      description: 'x'.repeat(2001),
    });
    expect(validateSync(tooLongUpdate)).toHaveLength(1);
  });
});

describe('ProjectAccessService', () => {
  function harness(
    membership: Record<string, unknown> | null = {
      role: ProjectRole.owner,
      user: { isActive: true, deletedAt: null },
    },
  ) {
    const prisma = {
      project: {
        findFirst: jest.fn(async () => ({
          id: PROJECT_ID,
          name: 'Project',
          status: ProjectStatus.active,
        })),
      },
      projectMember: {
        findUnique: jest.fn(async () => membership),
        findFirst: jest.fn(async () => ({ id: 'member-1' })),
        count: jest.fn(async () => 2),
      },
    } as unknown as PrismaService;
    return { service: new ProjectAccessService(prisma, new ProjectPolicyService()), prisma };
  }

  it('returns a project context for an active member', async () => {
    const h = harness();
    const context = await h.service.context(PROJECT_ID, USER_ID);
    expect(context.role).toBe(ProjectRole.owner);
    expect(context.userId).toBe(USER_ID);
  });

  it('rejects missing projects, non-members and inactive users', async () => {
    const missing = harness();
    (missing.prisma.project.findFirst as jest.Mock).mockResolvedValueOnce(null);
    await expect(missing.service.context(PROJECT_ID, USER_ID)).rejects.toThrow(NotFoundException);

    await expect(harness(null).service.context(PROJECT_ID, USER_ID)).rejects.toThrow(
      ForbiddenException,
    );
    await expect(
      harness({
        role: ProjectRole.viewer,
        user: { isActive: false, deletedAt: null },
      }).service.context(PROJECT_ID, USER_ID),
    ).rejects.toThrow(ForbiddenException);
  });

  it('checks writable projects and assignee membership', async () => {
    const h = harness({ role: ProjectRole.viewer, user: { isActive: true, deletedAt: null } });
    (h.prisma.project.findFirst as jest.Mock).mockResolvedValueOnce({
      id: PROJECT_ID,
      name: 'Project',
      status: ProjectStatus.archived,
    });
    await expect(h.service.assertWritable(PROJECT_ID, USER_ID)).rejects.toThrow(ForbiddenException);
    await expect(h.service.assertAssignee(PROJECT_ID, null)).resolves.toBeUndefined();
    await expect(h.service.assertAssignee(PROJECT_ID, USER_ID)).resolves.toBeUndefined();
    (h.prisma.projectMember.findFirst as jest.Mock).mockResolvedValueOnce(null);
    await expect(h.service.assertAssignee(PROJECT_ID, USER_ID)).rejects.toThrow(
      UnprocessableEntityException,
    );
  });

  it('reads member role and owner count', async () => {
    const h = harness();
    await expect(h.service.memberRole(PROJECT_ID, USER_ID)).resolves.toBe(ProjectRole.owner);
    await expect(h.service.countOwners(PROJECT_ID)).resolves.toBe(2);
  });
});

describe('Phase2AuditService', () => {
  it('writes sanitized structured events with correlation', () => {
    const log = jest.fn();
    const audit = new Phase2AuditService(
      { getId: () => 'request-1' } as unknown as CorrelationContextService,
      { log } as unknown as JsonLoggerService,
    );
    audit.record('task.updated', {
      actorId: USER_ID,
      entityType: 'task',
      entityId: 'task-1',
      oldData: { title: 'Old', fileKey: 'secret', password: 'hidden' },
      newData: { title: 'New', token: 'hidden', nested: { authorization: 'x', safe: 'ok' } },
      reason: 'status change',
    });
    const event = JSON.parse(log.mock.calls[0][0] as string) as Record<string, unknown>;
    expect(event).toMatchObject({
      event: 'phase2.task.updated',
      actorId: USER_ID,
      requestId: 'request-1',
      entityType: 'task',
      reason: 'status change',
    });
    expect(JSON.stringify(event)).not.toContain('secret');
    expect(JSON.stringify(event)).not.toContain('password');
    expect(JSON.stringify(event)).not.toContain('hidden');
    expect(event.newData).toMatchObject({ title: 'New' });
  });

  it('sanitizes arrays, nested objects and scalar fallback values', () => {
    const log = jest.fn();
    const audit = new Phase2AuditService(
      { getId: () => null } as unknown as CorrelationContextService,
      { log } as unknown as JsonLoggerService,
    );
    audit.record('task.created', {
      actorId: USER_ID,
      entityType: 'task',
      entityId: 'task-2',
      oldData: {
        items: [
          'x'.repeat(250),
          {
            password: 'hidden',
            count: 2,
            active: true,
            when: new Date(0),
            nothing: null,
            missing: undefined,
            big: BigInt(5),
          },
        ],
      },
      reason: 'r'.repeat(250),
    });
    const event = JSON.parse(log.mock.calls[0][0] as string) as {
      requestId: string | null;
      reason: string;
      oldData: {
        items: [
          string,
          {
            count: number;
            active: boolean;
            when: string;
            nothing: null;
            big: string;
          },
        ];
      };
    };
    expect(event.requestId).toBeNull();
    expect(event.reason).toHaveLength(200);
    expect(event.oldData.items[0]).toHaveLength(200);
    expect(event.oldData.items[1]).toMatchObject({
      count: 2,
      active: true,
      when: '1970-01-01T00:00:00.000Z',
      nothing: null,
      big: '5',
    });
    expect(JSON.stringify(event)).not.toContain('hidden');
    expect(event).not.toHaveProperty('newData');
  });
});

describe('CommentSanitizerService', () => {
  const service = new CommentSanitizerService();
  const mention = `@[Ada Lovelace](${USER_ID})`;

  it('parses unique canonical mentions', () => {
    expect(service.parseMentions(`${mention} and ${mention}`)).toEqual([
      { userId: USER_ID, displayName: 'Ada Lovelace' },
    ]);
  });

  it('renders safe basic Markdown and valid mentions', () => {
    const result = service.sanitize(
      `**bold** \`code\` [docs](https://example.com)\n${mention}<script>alert(1)</script>`,
      [USER_ID],
    );
    expect(result.html).toContain('<strong>bold</strong>');
    expect(result.html).toContain('<code>code</code>');
    expect(result.html).toContain('href="https://example.com"');
    expect(result.html).toContain('rel="noopener noreferrer nofollow"');
    expect(result.html).toContain(`data-user-id="${USER_ID}"`);
    expect(result.html).not.toContain('<script>');
    expect(result.html).toContain('&lt;script&gt;');
    expect(result.mentions).toHaveLength(1);
    expect(result.plain).toContain('@Ada Lovelace');
  });

  it('removes unrecognized mentions and control characters', () => {
    const other = '33333333-3333-4333-8333-333333333333';
    const result = service.sanitize(`@[Nobody](${other})\u0000ok`, [USER_ID]);
    expect(result.html).not.toContain('@Nobody');
    expect(result.html).not.toContain('\u0000');
    expect(result.mentions).toEqual([]);
  });
});

describe('AttachmentMimeService', () => {
  const service = new AttachmentMimeService();

  it.each([
    [[0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a], 'image/png', '.png'],
    [[0xff, 0xd8, 0xff], 'image/jpeg', '.jpg'],
    [[...Buffer.from('GIF89a')], 'image/gif', '.gif'],
    [[...Buffer.from('%PDF-1.7')], 'application/pdf', '.pdf'],
    [[0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1], 'application/msword', '.doc'],
    [[0x50, 0x4b, 0x03, 0x04], 'application/zip', '.zip'],
  ])('detects allowed signatures', (bytes, mimeType, extension) => {
    expect(service.detect(Buffer.from(bytes as number[]))).toEqual({ mimeType, extension });
  });

  it('detects office formats inside zip containers', () => {
    const docx = Buffer.concat([
      Buffer.from([0x50, 0x4b, 0x03, 0x04]),
      Buffer.from('word/document.xml'),
    ]);
    const xlsx = Buffer.concat([
      Buffer.from([0x50, 0x4b, 0x03, 0x04]),
      Buffer.from('xl/workbook.xml'),
    ]);
    const pptx = Buffer.concat([
      Buffer.from([0x50, 0x4b, 0x03, 0x04]),
      Buffer.from('ppt/presentation.xml'),
    ]);
    expect(service.detect(docx).mimeType).toContain('wordprocessingml');
    expect(service.detect(xlsx).mimeType).toContain('spreadsheetml');
    expect(service.detect(pptx).mimeType).toContain('presentationml');
  });

  it('rejects empty, oversized and disallowed files', () => {
    expect(() => service.detect(Buffer.alloc(0))).toThrow('empty');
    expect(() => service.detect(Buffer.alloc(MAX_ATTACHMENT_BYTES + 1))).toThrow('25 MB');
    expect(() => service.detect(Buffer.from('MZ\x90\x00malware'))).toThrow('not allowed');
  });
});

describe('StorageService', () => {
  let root: string;
  let local: StorageService;
  let s3: StorageService;

  beforeEach(async () => {
    root = await mkdtemp(join(tmpdir(), 'delflow-storage-'));
    local = new StorageService({
      storage: {
        driver: 'local',
        localPath: root,
        downloadTokenSecret: 'unit-test-download-secret',
      },
    } as unknown as AppConfigService);
    s3 = new StorageService({
      storage: {
        driver: 's3',
        endpoint: 'https://s3.example.test',
        bucket: 'delflow',
        region: 'us-east-1',
        accessKeyId: 'key',
        secretAccessKey: 'secret',
        forcePathStyle: true,
        downloadTokenSecret: 'unit-test-download-secret',
      },
    } as unknown as AppConfigService);
  });

  afterEach(async () => {
    await rm(root, { recursive: true, force: true });
  });

  it('generates safe random keys and rejects traversal', () => {
    expect(local.generateKey('.PDF')).toMatch(/^[0-9a-f-]{36}\.pdf$/);
    expect(local.generateKey('../../evil')).toMatch(/^[0-9a-f-]{36}$/);
    expect(() => local.assertSafeKey('../evil')).toThrow(InternalServerErrorException);
    expect(() => local.assertSafeKey('a/../b')).toThrow(InternalServerErrorException);
  });

  it('stores, reads and idempotently deletes local objects', async () => {
    const key = local.generateKey('.txt');
    await local.put(key, Buffer.from('hello'));
    await expect(readFile(join(root, key), 'utf8')).resolves.toBe('hello');
    await expect(local.read(key)).resolves.toEqual(Buffer.from('hello'));
    await local.delete(key);
    await local.delete(key);
    await expect(stat(join(root, key))).rejects.toThrow();
    await expect(local.signedUrl(key, 60)).resolves.toBeNull();
  });

  it('creates download tokens bound to attachment and user and rejects tampering', () => {
    const input = { attachmentId: 'attachment-1', userId: USER_ID, expiresAt: Date.now() + 60_000 };
    const token = local.createDownloadToken(input);
    expect(
      local.verifyDownloadToken(token, { attachmentId: input.attachmentId, userId: input.userId }),
    ).toBe(true);
    expect(local.verifyDownloadToken(token, { attachmentId: 'other', userId: input.userId })).toBe(
      false,
    );
    expect(
      local.verifyDownloadToken(`${token}x`, {
        attachmentId: input.attachmentId,
        userId: input.userId,
      }),
    ).toBe(false);
    expect(
      local.verifyDownloadToken('not-a-token', {
        attachmentId: input.attachmentId,
        userId: input.userId,
      }),
    ).toBe(false);
    const expired = local.createDownloadToken({ ...input, expiresAt: Date.now() - 1 });
    expect(
      local.verifyDownloadToken(expired, {
        attachmentId: input.attachmentId,
        userId: input.userId,
      }),
    ).toBe(false);
  });

  it('creates SigV4 presigned URLs and rejects incomplete S3 settings', async () => {
    const url = await s3.signedUrl('folder/file.pdf', 300);
    expect(url).toContain('https://s3.example.test/delflow/folder/file.pdf?');
    expect(url).toContain('X-Amz-Signature=');
    const missing = new StorageService({
      storage: { driver: 's3', localPath: root },
    } as unknown as AppConfigService);
    await expect(missing.signedUrl('file.pdf', 300)).rejects.toThrow(InternalServerErrorException);
  });

  it('rejects dot segments and unavailable local reads', async () => {
    expect(() => local.assertSafeKey('a/./b')).toThrow(InternalServerErrorException);
    await expect(local.read('missing.pdf')).rejects.toThrow(ServiceUnavailableException);
  });

  it('falls back to the development token secret when none is configured', () => {
    const dev = new StorageService({
      storage: { driver: 'local', localPath: root },
    } as unknown as AppConfigService);
    const input = {
      attachmentId: 'attachment-1',
      userId: USER_ID,
      expiresAt: Date.now() + 60_000,
    };
    const token = dev.createDownloadToken(input);
    expect(
      dev.verifyDownloadToken(token, { attachmentId: input.attachmentId, userId: input.userId }),
    ).toBe(true);
  });

  it('performs S3 object operations and maps transport failures', async () => {
    const originalFetch = globalThis.fetch;
    const ok = {
      ok: true,
      status: 200,
      arrayBuffer: async () => Buffer.from('body'),
    } as unknown as Response;
    const failure = { ok: false, status: 500 } as unknown as Response;
    const notFound = { ok: false, status: 404 } as unknown as Response;
    globalThis.fetch = jest
      .fn()
      .mockResolvedValueOnce(ok)
      .mockResolvedValueOnce(ok)
      .mockResolvedValueOnce(ok)
      .mockResolvedValueOnce(notFound)
      .mockResolvedValueOnce(failure)
      .mockResolvedValueOnce(failure)
      .mockResolvedValueOnce(failure) as unknown as typeof fetch;
    try {
      await expect(s3.put('file.pdf', Buffer.from('body'))).resolves.toBeUndefined();
      await expect(s3.read('file.pdf')).resolves.toEqual(Buffer.from('body'));
      await expect(s3.delete('file.pdf')).resolves.toBeUndefined();
      await expect(s3.delete('missing.pdf')).resolves.toBeUndefined();
      await expect(s3.put('file.pdf', Buffer.from('body'))).rejects.toThrow(
        ServiceUnavailableException,
      );
      await expect(s3.read('file.pdf')).rejects.toThrow(ServiceUnavailableException);
      await expect(s3.delete('file.pdf')).rejects.toThrow(ServiceUnavailableException);
    } finally {
      globalThis.fetch = originalFetch;
    }
  });
});
