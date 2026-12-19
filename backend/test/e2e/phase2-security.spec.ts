import request from 'supertest';
import type { SessionTokens } from './phase2-harness';
import { Phase2Harness, PHASE2_USERS, unwrap } from './phase2-harness';
import { MAX_ATTACHMENT_BYTES } from '../../src/modules/attachments/attachment-mime.service';
import { StorageService } from '../../src/modules/attachments/storage.service';
import { QUEUE_NAMES } from '../../src/queues/queue.constants';

jest.setTimeout(180_000);

interface Project {
  id: string;
  name: string;
  status: string;
  ownerId: string;
  viewerRole?: string;
}

interface Task {
  id: string;
  projectId: string;
  title: string;
  status: string;
  priority: string;
  assigneeId: string | null;
  createdBy: string;
}

interface Comment {
  id: string;
  taskId: string;
  authorId: string;
  content: string;
  mentionUserIds: string[];
}

interface Attachment {
  id: string;
  taskId: string;
  fileName: string;
  mimeType: string;
  downloadUrl?: string;
}

describe('Phase 2 isolated authorization and input-security', () => {
  let h: Phase2Harness;

  beforeAll(async () => {
    h = await Phase2Harness.create();
    await h.reset();
  });

  afterAll(async () => {
    await h.close();
  });

  beforeEach(async () => {
    await h.reset();
  });

  const auth = (token: SessionTokens): string => h.bearer(token.accessToken);

  async function createProject(token: SessionTokens, name = 'Secure project'): Promise<Project> {
    return unwrap<Project>(
      await h.http
        .post('/api/v1/projects')
        .set('Authorization', auth(token))
        .send({ name })
        .expect(201),
    );
  }

  async function addMember(
    token: SessionTokens,
    projectId: string,
    userId: string,
    role: string,
  ): Promise<void> {
    await h.http
      .post(`/api/v1/projects/${projectId}/members`)
      .set('Authorization', auth(token))
      .send({ userId, role })
      .expect(201);
  }

  async function createTask(
    token: SessionTokens,
    projectId: string,
    input: Record<string, unknown> = {},
  ): Promise<Task> {
    return unwrap<Task>(
      await h.http
        .post(`/api/v1/projects/${projectId}/tasks`)
        .set('Authorization', auth(token))
        .send({ title: 'Secure task', ...input })
        .expect(201),
    );
  }

  function upload(
    token: SessionTokens,
    taskId: string,
    fileName: string,
    buffer: Buffer,
    contentType = 'application/octet-stream',
  ): request.Test {
    return h.http
      .post(`/api/v1/tasks/${taskId}/attachments`)
      .set('Authorization', auth(token))
      .attach('files', buffer, { filename: fileName, contentType });
  }

  it('blocks BOLA and IDOR access to another project and its resources', async () => {
    const owner = await h.login(PHASE2_USERS.owner);
    const outsider = await h.login(PHASE2_USERS.outsider);
    const project = await createProject(owner);
    const task = await createTask(owner, project.id);
    const comment = unwrap<Comment>(
      await h.http
        .post(`/api/v1/tasks/${task.id}/comments`)
        .set('Authorization', auth(owner))
        .send({ content: 'Private note' })
        .expect(201),
    );
    const attachment = unwrap<Attachment[]>(
      await upload(owner, task.id, 'private.pdf', Buffer.from('%PDF-1.7 private')).expect(201),
    )[0]!;

    await h.http
      .get(`/api/v1/projects/${project.id}`)
      .set('Authorization', auth(outsider))
      .expect(403);
    await h.http
      .get(`/api/v1/projects/${project.id}/members`)
      .set('Authorization', auth(outsider))
      .expect(403);
    await h.http
      .get(`/api/v1/projects/${project.id}/tasks`)
      .set('Authorization', auth(outsider))
      .expect(403);
    await h.http.get(`/api/v1/tasks/${task.id}`).set('Authorization', auth(outsider)).expect(403);
    await h.http
      .get(`/api/v1/tasks/${task.id}/comments`)
      .set('Authorization', auth(outsider))
      .expect(403);
    await h.http
      .get(`/api/v1/tasks/${task.id}/attachments`)
      .set('Authorization', auth(outsider))
      .expect(403);
    await h.http
      .get(`/api/v1/attachments/${attachment.id}/download`)
      .set('Authorization', auth(outsider))
      .expect(403);
    await h.http
      .patch(`/api/v1/tasks/${task.id}/status`)
      .set('Authorization', auth(outsider))
      .send({ status: 'done' })
      .expect(403);
    await h.http
      .delete(`/api/v1/comments/${comment.id}`)
      .set('Authorization', auth(outsider))
      .expect(403);
    await h.http
      .delete(`/api/v1/attachments/${attachment.id}`)
      .set('Authorization', auth(outsider))
      .expect(403);
  });

  it('rejects inactive memberships even when an access token was already issued', async () => {
    const owner = await h.login(PHASE2_USERS.owner);
    const contributor = await h.login(PHASE2_USERS.contributor);
    const project = await createProject(owner);
    await addMember(owner, project.id, await h.userId(PHASE2_USERS.contributor), 'contributor');
    await h.http
      .get(`/api/v1/projects/${project.id}`)
      .set('Authorization', auth(contributor))
      .expect(200);

    await h.prisma.user.update({
      where: { email: PHASE2_USERS.contributor },
      data: { isActive: false },
    });
    await h.http
      .get(`/api/v1/projects/${project.id}`)
      .set('Authorization', auth(contributor))
      .expect(401);
  });

  it('enforces project-role boundaries and prevents role escalation', async () => {
    const owner = await h.login(PHASE2_USERS.owner);
    const manager = await h.login(PHASE2_USERS.manager);
    const contributor = await h.login(PHASE2_USERS.contributor);
    const viewer = await h.login(PHASE2_USERS.viewer);
    const project = await createProject(owner);
    const managerId = await h.userId(PHASE2_USERS.manager);
    const contributorId = await h.userId(PHASE2_USERS.contributor);
    const viewerId = await h.userId(PHASE2_USERS.viewer);
    await addMember(owner, project.id, managerId, 'manager');
    await addMember(owner, project.id, contributorId, 'contributor');
    await addMember(owner, project.id, viewerId, 'viewer');

    await h.http
      .post(`/api/v1/projects/${project.id}/tasks`)
      .set('Authorization', auth(viewer))
      .send({ title: 'Viewer write' })
      .expect(403);
    await h.http
      .post(`/api/v1/projects/${project.id}/tasks`)
      .set('Authorization', auth(contributor))
      .send({ title: 'Contributor write' })
      .expect(201);
    await h.http
      .patch(`/api/v1/projects/${project.id}`)
      .set('Authorization', auth(contributor))
      .send({ name: 'Escalated' })
      .expect(403);
    await h.http
      .post(`/api/v1/projects/${project.id}/members`)
      .set('Authorization', auth(contributor))
      .send({ userId: await h.userId(PHASE2_USERS.outsider), role: 'viewer' })
      .expect(403);
    await h.http
      .post(`/api/v1/projects/${project.id}/members`)
      .set('Authorization', auth(manager))
      .send({ userId: await h.userId(PHASE2_USERS.outsider), role: 'manager' })
      .expect(403);
    await h.http
      .post(`/api/v1/projects/${project.id}/members`)
      .set('Authorization', auth(manager))
      .send({ userId: await h.userId(PHASE2_USERS.outsider), role: 'owner' })
      .expect(403);
    await h.http
      .patch(`/api/v1/projects/${project.id}/members/${contributorId}`)
      .set('Authorization', auth(manager))
      .send({ role: 'owner' })
      .expect(403);
    await h.http
      .delete(`/api/v1/projects/${project.id}/members/${contributorId}`)
      .set('Authorization', auth(manager))
      .expect(204);
    await h.http
      .post(`/api/v1/projects/${project.id}/members`)
      .set('Authorization', auth(manager))
      .send({ userId: contributorId, role: 'contributor' })
      .expect(201);

    const ownerTask = await createTask(owner, project.id);
    await h.http
      .delete(`/api/v1/tasks/${ownerTask.id}`)
      .set('Authorization', auth(contributor))
      .expect(403);
    await h.http
      .delete(`/api/v1/tasks/${ownerTask.id}`)
      .set('Authorization', auth(manager))
      .expect(204);
  });

  it('rejects a cross-project assignee and inactive assignee', async () => {
    const owner = await h.login(PHASE2_USERS.owner);
    const admin = await h.login(PHASE2_USERS.admin);
    const contributorId = await h.userId(PHASE2_USERS.contributor);
    const projectA = await createProject(owner, 'Project A');
    const projectB = await createProject(admin, 'Project B');
    await addMember(admin, projectB.id, contributorId, 'contributor');

    await h.http
      .post(`/api/v1/projects/${projectA.id}/tasks`)
      .set('Authorization', auth(owner))
      .send({ title: 'Cross-project assignee', assigneeId: contributorId })
      .expect(422);

    await addMember(owner, projectA.id, contributorId, 'contributor');
    await h.prisma.user.update({ where: { id: contributorId }, data: { isActive: false } });
    await h.http
      .post(`/api/v1/projects/${projectA.id}/tasks`)
      .set('Authorization', auth(owner))
      .send({ title: 'Inactive assignee', assigneeId: contributorId })
      .expect(422);
  });

  it('keeps archived projects read-only for managers but owner-writable', async () => {
    const owner = await h.login(PHASE2_USERS.owner);
    const manager = await h.login(PHASE2_USERS.manager);
    const project = await createProject(owner);
    const task = await createTask(owner, project.id);
    await addMember(owner, project.id, await h.userId(PHASE2_USERS.manager), 'manager');
    await h.http
      .patch(`/api/v1/projects/${project.id}`)
      .set('Authorization', auth(owner))
      .send({ status: 'archived' })
      .expect(200);

    await h.http
      .get(`/api/v1/projects/${project.id}`)
      .set('Authorization', auth(manager))
      .expect(200);
    await h.http
      .post(`/api/v1/projects/${project.id}/tasks`)
      .set('Authorization', auth(manager))
      .send({ title: 'Archived write' })
      .expect(403);
    await h.http
      .post(`/api/v1/projects/${project.id}/members`)
      .set('Authorization', auth(manager))
      .send({ userId: await h.userId(PHASE2_USERS.outsider), role: 'viewer' })
      .expect(403);
    await h.http
      .delete(`/api/v1/projects/${project.id}`)
      .set('Authorization', auth(manager))
      .expect(403);
    await upload(manager, task.id, 'archived.pdf', Buffer.from('%PDF-1.7 archived')).expect(403);
    await h.http
      .post(`/api/v1/projects/${project.id}/tasks`)
      .set('Authorization', auth(owner))
      .send({ title: 'Owner still writable' })
      .expect(201);
  });

  it('rejects mass-assignment fields, unsafe sort/filter values and oversized payloads', async () => {
    const owner = await h.login(PHASE2_USERS.owner);
    const project = await createProject(owner);
    const outsiderId = await h.userId(PHASE2_USERS.outsider);

    await h.http
      .patch(`/api/v1/projects/${project.id}`)
      .set('Authorization', auth(owner))
      .send({ name: 'Renamed', ownerId: outsiderId, deletedAt: '2020-01-01T00:00:00.000Z' })
      .expect(400);
    expect((await h.prisma.project.findUniqueOrThrow({ where: { id: project.id } })).ownerId).toBe(
      await h.userId(PHASE2_USERS.owner),
    );

    await h.http
      .post(`/api/v1/projects/${project.id}/tasks`)
      .set('Authorization', auth(owner))
      .send({ title: 'Mass assignment', createdBy: outsiderId, projectId: 'other' })
      .expect(400);

    for (const query of [
      { sort: 'id; DROP TABLE tasks' },
      { order: 'asc; DELETE FROM tasks' },
      { pageSize: 101 },
      { dueBefore: 'not-a-date' },
      { status: 'BOGUS' },
    ]) {
      await h.http
        .get(`/api/v1/projects/${project.id}/tasks`)
        .query(query)
        .set('Authorization', auth(owner))
        .expect(400);
    }
    expect((await h.prisma.task.count()).toString()).toBe('0');

    await h.http
      .post(`/api/v1/projects/${project.id}/tasks`)
      .set('Authorization', auth(owner))
      .send({ title: 'x'.repeat(256) })
      .expect(400);

    await h.http
      .post('/api/v1/projects')
      .set('Authorization', auth(owner))
      .send({ name: 'Description boundary', description: 'x'.repeat(2000) })
      .expect(201);
    await h.http
      .post('/api/v1/projects')
      .set('Authorization', auth(owner))
      .send({ name: 'Description too long', description: 'x'.repeat(2001) })
      .expect(400);
  });

  it('sanitizes Markdown/XSS, queues only real-member mentions and enforces length limits', async () => {
    const owner = await h.login(PHASE2_USERS.owner);
    const contributor = await h.login(PHASE2_USERS.contributor);
    const project = await createProject(owner);
    await addMember(owner, project.id, await h.userId(PHASE2_USERS.contributor), 'contributor');
    const task = await createTask(owner, project.id);
    const contributorId = await h.userId(PHASE2_USERS.contributor);
    const outsiderId = await h.userId(PHASE2_USERS.outsider);

    const comment = unwrap<Comment>(
      await h.http
        .post(`/api/v1/tasks/${task.id}/comments`)
        .set('Authorization', auth(owner))
        .send({
          content: `**Hi** @[Contributor](${contributorId}) @[Outsider](${outsiderId}) <script>alert(1)</script> [link](javascript:alert(1))`,
        })
        .expect(201),
    );
    expect(comment.content).toContain('<strong>Hi</strong>');
    expect(comment.content).toContain(`data-user-id="${contributorId}"`);
    expect(comment.content).not.toContain(outsiderId);
    expect(comment.content).not.toContain('<script>');
    expect(comment.content).not.toContain('href="javascript:');
    expect(comment.mentionUserIds).toEqual([contributorId]);

    const jobs = await h.queues.get(QUEUE_NAMES.EMAIL).getJobs(['waiting', 'delayed']);
    const mentions = jobs.filter(
      (job) => job.name === 'notification' && job.data.type === 'comment_mention',
    );
    expect(mentions).toHaveLength(1);
    expect(mentions[0]!.data.to).toBe(PHASE2_USERS.contributor);
    expect(mentions[0]!.data.requestId).toBeTruthy();

    await h.http
      .post(`/api/v1/tasks/${task.id}/comments`)
      .set('Authorization', auth(contributor))
      .send({ content: '' })
      .expect(400);
    await h.http
      .post(`/api/v1/tasks/${task.id}/comments`)
      .set('Authorization', auth(contributor))
      .send({ content: 'x'.repeat(5001) })
      .expect(400);
  });

  it('detects file type server-side, blocks spoofing/oversize and sanitizes traversal names', async () => {
    const owner = await h.login(PHASE2_USERS.owner);
    const project = await createProject(owner);
    const task = await createTask(owner, project.id);

    const spoofed = unwrap<Attachment[]>(
      await upload(
        owner,
        task.id,
        'payload.exe',
        Buffer.from('%PDF-1.7 disguised'),
        'image/png',
      ).expect(201),
    );
    expect(spoofed[0]!.mimeType).toBe('application/pdf');
    const stored = await h.prisma.taskAttachment.findUniqueOrThrow({
      where: { id: spoofed[0]!.id },
    });
    expect(stored.fileKey).toMatch(/^[0-9a-f-]{36}\.pdf$/);
    expect(stored.fileKey).not.toContain('.exe');

    await upload(
      owner,
      task.id,
      'fake.png',
      Buffer.from('MZ\x90\x00 not a png'),
      'image/png',
    ).expect(400);
    await upload(owner, task.id, 'huge.bin', Buffer.alloc(MAX_ATTACHMENT_BYTES + 1, 'a')).expect(
      413,
    );
    await upload(owner, task.id, 'empty.pdf', Buffer.alloc(0)).expect(400);

    const traversal = unwrap<Attachment[]>(
      await upload(owner, task.id, '..\\..\\..\\secret.pdf', Buffer.from('%PDF-1.7 safe')).expect(
        201,
      ),
    );
    expect(traversal[0]!.fileName).toBe('secret.pdf');
    const traversalStored = await h.prisma.taskAttachment.findUniqueOrThrow({
      where: { id: traversal[0]!.id },
    });
    expect(traversalStored.fileKey).not.toContain('..');
    expect(traversalStored.fileKey).not.toContain('/');
  });

  it('requires membership, a bound token and an unexpired token for downloads', async () => {
    const owner = await h.login(PHASE2_USERS.owner);
    const manager = await h.login(PHASE2_USERS.manager);
    const outsider = await h.login(PHASE2_USERS.outsider);
    const project = await createProject(owner);
    await addMember(owner, project.id, await h.userId(PHASE2_USERS.manager), 'manager');
    const task = await createTask(owner, project.id);
    const attachment = unwrap<Attachment[]>(
      await upload(owner, task.id, 'bound.pdf', Buffer.from('%PDF-1.7 bound')).expect(201),
    )[0]!;
    const download = unwrap<Attachment>(
      await h.http
        .get(`/api/v1/attachments/${attachment.id}/download`)
        .set('Authorization', auth(owner))
        .expect(200),
    );
    const path = download.downloadUrl!.replace(/^\/api\//, '/api/v1/');

    await h.http.get(path).set('Authorization', auth(manager)).expect(400);
    await h.http
      .get(path.replace('token=', 'token=invalid'))
      .set('Authorization', auth(owner))
      .expect(400);
    await h.http.get(path).set('Authorization', auth(outsider)).expect(403);

    const storage = h.app.get(StorageService);
    const expired = storage.createDownloadToken({
      attachmentId: attachment.id,
      userId: await h.userId(PHASE2_USERS.owner),
      expiresAt: Date.now() - 1000,
    });
    await h.http
      .get(`/api/v1/attachments/${attachment.id}/content?token=${encodeURIComponent(expired)}`)
      .set('Authorization', auth(owner))
      .expect(400);

    expect(JSON.stringify(download)).not.toContain(
      (await h.prisma.taskAttachment.findUniqueOrThrow({ where: { id: attachment.id } })).fileKey,
    );
  });
});
