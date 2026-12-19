import { TaskPriority, TaskStatus } from '@prisma/client';
import { QUEUE_NAMES } from '../../src/queues/queue.constants';
import type { SessionTokens } from './phase2-harness';
import { Phase2Harness, PHASE2_USERS, unwrap } from './phase2-harness';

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
  status: TaskStatus;
  priority: TaskPriority;
  assigneeId: string | null;
  completedAt: string | null;
  dueDate: string | null;
}

interface Comment {
  id: string;
  taskId: string;
  authorId: string;
  content: string;
  rawContent: string;
  mentionUserIds: string[];
}

interface Attachment {
  id: string;
  taskId: string;
  fileName: string;
  mimeType: string;
  sizeBytes: string;
  downloadUrl?: string;
}

describe('Phase 2 isolated database integration', () => {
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

  async function tokens(email: string = PHASE2_USERS.owner): Promise<SessionTokens> {
    return h.login(email);
  }

  async function createProject(auth: SessionTokens, name = 'Alpha project'): Promise<Project> {
    const response = await h.http
      .post('/api/v1/projects')
      .set('Authorization', h.bearer(auth.accessToken))
      .send({ name, description: '  Integration notes  ' })
      .expect(201);
    return unwrap<Project>(response);
  }

  async function addMember(
    auth: SessionTokens,
    projectId: string,
    role: string,
    user: string = PHASE2_USERS.contributor,
  ): Promise<void> {
    await h.http
      .post(`/api/v1/projects/${projectId}/members`)
      .set('Authorization', h.bearer(auth.accessToken))
      .send({ userId: await h.userId(user), role })
      .expect(201);
  }

  async function createTask(
    auth: SessionTokens,
    projectId: string,
    input: Record<string, unknown> = {},
  ): Promise<Task> {
    const response = await h.http
      .post(`/api/v1/projects/${projectId}/tasks`)
      .set('Authorization', h.bearer(auth.accessToken))
      .send({ title: 'Integration task', ...input })
      .expect(201);
    return unwrap<Task>(response);
  }

  async function uploadAttachment(
    auth: SessionTokens,
    taskId: string,
    fileName = 'notes.pdf',
  ): Promise<Attachment> {
    const response = await h.http
      .post(`/api/v1/tasks/${taskId}/attachments`)
      .set('Authorization', h.bearer(auth.accessToken))
      .attach('files', Buffer.from('%PDF-1.7 integration'), {
        filename: fileName,
        contentType: 'application/octet-stream',
      })
      .expect(201);
    return unwrap<Attachment[]>(response)[0]!;
  }

  it('deploys exactly the five Phase 2 tables and four enums without dropping Phase 1 tables', async () => {
    const tables = await h.prisma.$queryRaw<Array<{ table_name: string }>>`
      SELECT table_name FROM information_schema.tables
      WHERE table_schema = 'public'
      AND table_name IN ('projects', 'project_members', 'tasks', 'task_comments', 'task_attachments')
    `;
    expect(tables.map((row) => row.table_name).sort()).toEqual([
      'project_members',
      'projects',
      'task_attachments',
      'task_comments',
      'tasks',
    ]);

    const enums = await h.prisma.$queryRaw<Array<{ typname: string }>>`
      SELECT typname FROM pg_type
      WHERE typname IN ('project_status', 'project_role', 'task_status', 'task_priority')
    `;
    expect(enums.map((row) => row.typname).sort()).toEqual([
      'project_role',
      'project_status',
      'task_priority',
      'task_status',
    ]);

    const phase1Tables = await h.prisma.$queryRaw<Array<{ count: bigint }>>`
      SELECT COUNT(*)::bigint AS count FROM information_schema.tables
      WHERE table_schema = 'public'
      AND table_name IN ('users', 'roles', 'permissions', 'user_roles', 'refresh_tokens')
    `;
    expect(Number(phase1Tables[0]!.count)).toBe(5);
  });

  it('creates a project with an owner membership and scopes lists to members', async () => {
    const owner = await tokens();
    const project = await createProject(owner);
    expect(project.viewerRole).toBe('owner');
    expect(project.status).toBe('active');

    const membership = await h.prisma.projectMember.findUniqueOrThrow({
      where: {
        projectId_userId: { projectId: project.id, userId: await h.userId(PHASE2_USERS.owner) },
      },
    });
    expect(membership.role).toBe('owner');

    const ownerList = await h.http
      .get('/api/v1/projects')
      .set('Authorization', h.bearer(owner.accessToken))
      .expect(200);
    expect(unwrap<{ items: Project[] }>(ownerList).items).toHaveLength(1);

    const outsider = await tokens(PHASE2_USERS.outsider);
    const outsiderList = await h.http
      .get('/api/v1/projects')
      .set('Authorization', h.bearer(outsider.accessToken))
      .expect(200);
    expect(unwrap<{ items: Project[] }>(outsiderList).items).toEqual([]);
  });

  it('enforces member roles, duplicate membership and last-owner protection', async () => {
    const owner = await tokens();
    const project = await createProject(owner);
    await addMember(owner, project.id, 'manager', PHASE2_USERS.manager);
    await addMember(owner, project.id, 'contributor');
    await addMember(owner, project.id, 'viewer', PHASE2_USERS.viewer);

    await h.http
      .post(`/api/v1/projects/${project.id}/members`)
      .set('Authorization', h.bearer(owner.accessToken))
      .send({ userId: await h.userId(PHASE2_USERS.contributor), role: 'contributor' })
      .expect(409);

    await h.http
      .patch(`/api/v1/projects/${project.id}/members/${await h.userId(PHASE2_USERS.owner)}`)
      .set('Authorization', h.bearer(owner.accessToken))
      .send({ role: 'viewer' })
      .expect(403);

    await h.http
      .delete(`/api/v1/projects/${project.id}/members/${await h.userId(PHASE2_USERS.owner)}`)
      .set('Authorization', h.bearer(owner.accessToken))
      .expect(403);

    const task = await createTask(owner, project.id, {
      assigneeId: await h.userId(PHASE2_USERS.contributor),
    });
    await h.http
      .delete(`/api/v1/projects/${project.id}/members/${await h.userId(PHASE2_USERS.contributor)}`)
      .set('Authorization', h.bearer(owner.accessToken))
      .expect(204);

    const updated = await h.prisma.task.findUniqueOrThrow({ where: { id: task.id } });
    expect(updated.assigneeId).toBeNull();
  });

  it('supports task filters, completion stamps, due dates and soft-delete cascade', async () => {
    const owner = await tokens();
    const project = await createProject(owner);
    const first = await createTask(owner, project.id, {
      title: 'Alpha task',
      status: TaskStatus.done,
      priority: TaskPriority.high,
      dueDate: '2099-01-01',
    });
    const second = await createTask(owner, project.id, {
      title: 'Beta task',
      priority: TaskPriority.low,
    });
    expect(first.completedAt).not.toBeNull();
    expect(second.completedAt).toBeNull();

    await h.http
      .post(`/api/v1/projects/${project.id}/tasks`)
      .set('Authorization', h.bearer(owner.accessToken))
      .send({ title: 'Past task', dueDate: '2000-01-01' })
      .expect(400);

    const filtered = await h.http
      .get(`/api/v1/projects/${project.id}/tasks`)
      .query({
        status: TaskStatus.todo,
        priority: TaskPriority.low,
        search: 'beta',
        page: 1,
        pageSize: 1,
      })
      .set('Authorization', h.bearer(owner.accessToken))
      .expect(200);
    const list = unwrap<{ items: Task[]; meta: { total: number } }>(filtered);
    expect(list.meta.total).toBe(1);
    expect(list.items[0]!.id).toBe(second.id);

    await h.http
      .patch(`/api/v1/tasks/${second.id}`)
      .set('Authorization', h.bearer(owner.accessToken))
      .send({ status: TaskStatus.done })
      .expect(200);
    const completed = await h.prisma.task.findUniqueOrThrow({ where: { id: second.id } });
    expect(completed.completedAt).not.toBeNull();
    await h.http
      .patch(`/api/v1/tasks/${second.id}/status`)
      .set('Authorization', h.bearer(owner.accessToken))
      .send({ status: TaskStatus.in_progress })
      .expect(200);
    const reopened = await h.prisma.task.findUniqueOrThrow({ where: { id: second.id } });
    expect(reopened.completedAt).toBeNull();

    const commentResponse = await h.http
      .post(`/api/v1/tasks/${second.id}/comments`)
      .set('Authorization', h.bearer(owner.accessToken))
      .send({ content: '**Review** complete' })
      .expect(201);
    const comment = unwrap<Comment>(commentResponse);
    const attachment = await uploadAttachment(owner, second.id);

    await h.http
      .delete(`/api/v1/tasks/${second.id}`)
      .set('Authorization', h.bearer(owner.accessToken))
      .expect(204);
    expect(
      (await h.prisma.task.findUniqueOrThrow({ where: { id: second.id } })).deletedAt,
    ).not.toBeNull();
    expect(
      (await h.prisma.taskComment.findUniqueOrThrow({ where: { id: comment.id } })).deletedAt,
    ).not.toBeNull();
    expect(
      (await h.prisma.taskAttachment.findUniqueOrThrow({ where: { id: attachment.id } })).deletedAt,
    ).not.toBeNull();
  });

  it('sanitizes comments, enforces the 15-minute window and soft-deletes', async () => {
    const owner = await tokens();
    const project = await createProject(owner);
    const task = await createTask(owner, project.id);

    const created = await h.http
      .post(`/api/v1/tasks/${task.id}/comments`)
      .set('Authorization', h.bearer(owner.accessToken))
      .send({ content: '**bold** <script>alert(1)</script>' })
      .expect(201);
    const comment = unwrap<Comment>(created);
    expect(comment.content).toContain('<strong>bold</strong>');
    expect(comment.content).not.toContain('<script>');
    expect(comment.content).toContain('&lt;script&gt;');

    await h.http
      .patch(`/api/v1/comments/${comment.id}`)
      .set('Authorization', h.bearer(owner.accessToken))
      .send({ content: 'Edited in time' })
      .expect(200);

    await h.prisma.taskComment.update({
      where: { id: comment.id },
      data: { createdAt: new Date(Date.now() - 16 * 60 * 1000) },
    });
    await h.http
      .patch(`/api/v1/comments/${comment.id}`)
      .set('Authorization', h.bearer(owner.accessToken))
      .send({ content: 'Too late' })
      .expect(403);
    await h.http
      .delete(`/api/v1/comments/${comment.id}`)
      .set('Authorization', h.bearer(owner.accessToken))
      .expect(204);

    const listed = await h.http
      .get(`/api/v1/tasks/${task.id}/comments`)
      .set('Authorization', h.bearer(owner.accessToken))
      .expect(200);
    expect(unwrap<{ items: Comment[] }>(listed).items).toEqual([]);
  });

  it('stores only attachment metadata, issues authorized downloads and schedules cleanup', async () => {
    const owner = await tokens();
    const project = await createProject(owner);
    const task = await createTask(owner, project.id);
    const attachment = await uploadAttachment(owner, task.id, '../../notes.pdf');

    expect(attachment.fileName).toBe('notes.pdf');
    expect(attachment.mimeType).toBe('application/pdf');
    expect(attachment.sizeBytes).toBe('20');
    const stored = await h.prisma.taskAttachment.findUniqueOrThrow({
      where: { id: attachment.id },
    });
    expect(stored.fileKey).toMatch(/^[0-9a-f-]{36}\.pdf$/);
    expect(JSON.stringify(attachment)).not.toContain(stored.fileKey);

    const columns = await h.prisma.$queryRaw<Array<{ column_name: string }>>`
      SELECT column_name FROM information_schema.columns
      WHERE table_schema = 'public' AND table_name = 'task_attachments'
    `;
    expect(columns.map((row) => row.column_name)).not.toContain('data');
    expect(columns.map((row) => row.column_name)).not.toContain('content');

    const downloadResponse = await h.http
      .get(`/api/v1/attachments/${attachment.id}/download`)
      .set('Authorization', h.bearer(owner.accessToken))
      .expect(200);
    const download = unwrap<Attachment>(downloadResponse);
    expect(download.downloadUrl).toContain(`/api/attachments/${attachment.id}/content?token=`);
    expect(JSON.stringify(download)).not.toContain(stored.fileKey);

    const contentUrl = download.downloadUrl!.replace(/^\/api\//, '/api/v1/');
    const content = await h.http
      .get(contentUrl)
      .set('Authorization', h.bearer(owner.accessToken))
      .expect(200);
    expect(Buffer.isBuffer(content.body)).toBe(true);
    expect((content.body as Buffer).toString('latin1')).toContain('%PDF-1.7');

    await h.http
      .delete(`/api/v1/attachments/${attachment.id}`)
      .set('Authorization', h.bearer(owner.accessToken))
      .expect(204);
    expect(
      (await h.prisma.taskAttachment.findUniqueOrThrow({ where: { id: attachment.id } })).deletedAt,
    ).not.toBeNull();

    const delayed = await h.queues.get('scheduler').getDelayed();
    expect(
      delayed.some(
        (job) => job.name === 'attachment-cleanup' && job.data.fileKey === stored.fileKey,
      ),
    ).toBe(true);
  });

  it('queues task assignment and status notification emails through the existing email queue', async () => {
    const owner = await tokens();
    const project = await createProject(owner);
    const contributorId = await h.userId(PHASE2_USERS.contributor);
    await addMember(owner, project.id, 'contributor');

    const task = await createTask(owner, project.id, { assigneeId: contributorId });
    const jobs = await h.queues.get(QUEUE_NAMES.EMAIL).getJobs(['waiting', 'delayed']);
    const created = jobs.filter(
      (job) =>
        job.name === 'notification' &&
        job.data.type === 'task_assigned' &&
        job.data.to === PHASE2_USERS.contributor,
    );
    expect(created).toHaveLength(1);
    expect(created[0]!.data.title).toContain(task.title);
    expect(created[0]!.data.message).toContain(task.title);
    expect(created[0]!.data.requestId).toBeTruthy();

    await h.queues.get(QUEUE_NAMES.EMAIL).drain(true);
    await h.http
      .patch(`/api/v1/tasks/${task.id}/status`)
      .set('Authorization', h.bearer(owner.accessToken))
      .send({ status: TaskStatus.done })
      .expect(200);
    const afterStatus = await h.queues.get(QUEUE_NAMES.EMAIL).getJobs(['waiting', 'delayed']);
    expect(
      afterStatus.some(
        (job) => job.name === 'notification' && job.data.type === 'task_status_changed',
      ),
    ).toBe(true);

    await h.queues.get(QUEUE_NAMES.EMAIL).drain(true);
    await addMember(owner, project.id, 'viewer', PHASE2_USERS.viewer);
    await h.http
      .patch(`/api/v1/tasks/${task.id}`)
      .set('Authorization', h.bearer(owner.accessToken))
      .send({ assigneeId: await h.userId(PHASE2_USERS.viewer) })
      .expect(200);
    const afterAssignee = await h.queues.get(QUEUE_NAMES.EMAIL).getJobs(['waiting', 'delayed']);
    const reassigned = afterAssignee.find(
      (job) =>
        job.name === 'notification' &&
        job.data.type === 'task_assigned' &&
        job.data.to === PHASE2_USERS.viewer,
    );
    expect(reassigned).toBeTruthy();
    expect(reassigned!.data.title).toContain(task.title);
  });

  it('soft-deletes a project and its task records transactionally', async () => {
    const owner = await tokens();
    const project = await createProject(owner, 'Delete me');
    const task = await createTask(owner, project.id);
    const comment = unwrap<Comment>(
      await h.http
        .post(`/api/v1/tasks/${task.id}/comments`)
        .set('Authorization', h.bearer(owner.accessToken))
        .send({ content: 'Will be deleted' })
        .expect(201),
    );
    const attachment = await uploadAttachment(owner, task.id);

    await h.http
      .delete(`/api/v1/projects/${project.id}`)
      .set('Authorization', h.bearer(owner.accessToken))
      .expect(204);

    expect(
      (await h.prisma.project.findUniqueOrThrow({ where: { id: project.id } })).deletedAt,
    ).not.toBeNull();
    expect(
      (await h.prisma.task.findUniqueOrThrow({ where: { id: task.id } })).deletedAt,
    ).not.toBeNull();
    expect(
      (await h.prisma.taskComment.findUniqueOrThrow({ where: { id: comment.id } })).deletedAt,
    ).not.toBeNull();
    expect(
      (await h.prisma.taskAttachment.findUniqueOrThrow({ where: { id: attachment.id } })).deletedAt,
    ).not.toBeNull();
  });
});
