import { apiClient } from '@/services/api-client';
import { uploadAttachments } from '@/services/attachments.service';
import { createComment, deleteComment, updateComment } from '@/services/comments.service';
import { ensureCsrfToken } from '@/services/csrf.service';
import { listTasks } from '@/services/projects.service';
import { getTask, updateTaskStatus } from '@/services/tasks.service';
import type { ListTasksQuery } from '@/types/task.type';

jest.mock('@/services/api-client', () => ({
  apiClient: {
    get: jest.fn(),
    post: jest.fn(),
    patch: jest.fn(),
    delete: jest.fn(),
  },
}));

jest.mock('@/services/csrf.service', () => ({
  ensureCsrfToken: jest.fn().mockResolvedValue(undefined),
  readCsrfCookie: jest.fn().mockReturnValue('csrf-token'),
}));

const client = apiClient as jest.Mocked<typeof apiClient>;
const ID = '4bc92b78-d39c-48a9-858f-d89aae422722';
const TASK_ID = '181477d4-6049-4692-b172-3f9ceaf8f685';

function taskPayload() {
  return {
    id: TASK_ID,
    projectId: ID,
    title: 'Implement tasks',
    description: null,
    status: 'todo',
    priority: 'medium',
    assigneeId: null,
    createdBy: ID,
    dueDate: null,
    completedAt: null,
    createdAt: '2026-11-27T00:00:00.000Z',
    updatedAt: '2026-11-27T00:00:00.000Z',
  };
}

function envelope(data: unknown) {
  return { statusCode: 200, data };
}

describe('Phase 2 frontend services', () => {
  it('forwards all task filters and pagination to the BFF', async () => {
    client.get.mockResolvedValueOnce({
      data: envelope({ items: [taskPayload()], meta: { total: 1, page: 2, pageSize: 20 } }),
    });
    const query: ListTasksQuery = {
      page: 2,
      pageSize: 20,
      status: 'in_progress',
      priority: 'high',
      assigneeId: ID,
      search: 'api',
      dueAfter: '2026-11-01',
      dueBefore: '2026-12-01',
      sort: 'dueDate',
      order: 'asc',
    };
    const result = await listTasks(ID, query);

    expect(result.items).toHaveLength(1);
    expect(client.get).toHaveBeenCalledWith(`/projects/${ID}/tasks`, {
      params: Object.fromEntries(Object.entries(query).map(([key, value]) => [key, String(value)])),
      signal: undefined,
    });
  });

  it('omits empty and all-valued query parameters', async () => {
    client.get.mockResolvedValueOnce({
      data: envelope({ items: [], meta: { total: 0, page: 1, pageSize: 20 } }),
    });
    await listTasks(ID, {
      page: 1,
      pageSize: 20,
      status: 'all',
      priority: 'all',
      assigneeId: '',
      search: '',
      sort: 'updatedAt',
      order: 'desc',
    });

    expect(client.get).toHaveBeenCalledWith(`/projects/${ID}/tasks`, {
      params: { page: '1', pageSize: '20', sort: 'updatedAt', order: 'desc' },
      signal: undefined,
    });
  });

  it('reads and updates tasks through the CSRF-protected BFF routes', async () => {
    client.get.mockResolvedValueOnce({ data: envelope(taskPayload()) });
    client.patch.mockResolvedValue({ data: envelope({ ...taskPayload(), status: 'done' }) });

    await expect(getTask(TASK_ID)).resolves.toMatchObject({ status: 'todo' });
    await expect(updateTaskStatus(TASK_ID, 'done')).resolves.toMatchObject({ status: 'done' });
    expect(client.patch).toHaveBeenCalledWith(`/tasks/${TASK_ID}`, { status: 'done' });
    expect(ensureCsrfToken).toHaveBeenCalled();
  });

  it('posts multipart form data and reports upload progress', async () => {
    client.post.mockResolvedValueOnce({
      data: envelope([
        {
          id: ID,
          taskId: TASK_ID,
          uploadedBy: ID,
          fileName: 'report.pdf',
          mimeType: 'application/pdf',
          sizeBytes: '20',
          createdAt: '2026-11-27T00:00:00.000Z',
        },
      ]),
    });
    const file = new File(['%PDF-1.7 test'], 'report.pdf', { type: 'application/pdf' });
    const onProgress = jest.fn();
    const result = await uploadAttachments(TASK_ID, [file], onProgress);

    expect(result).toHaveLength(1);
    const [url, body, config] = client.post.mock.calls[0]!;
    const formData = body as FormData;
    expect(url).toBe(`/tasks/${TASK_ID}/attachments`);
    expect(formData.getAll('files')).toHaveLength(1);
    expect((formData.get('files') as File).name).toBe(file.name);
    expect(config?.timeout).toBe(60_000);
    expect(typeof config?.onUploadProgress).toBe('function');
    const progress = config?.onUploadProgress as (event: { loaded: number; total: number }) => void;
    progress({ loaded: 50, total: 100 });
    expect(onProgress).toHaveBeenCalledWith(50);
  });

  it('creates, edits and deletes comments through the BFF', async () => {
    const comment = {
      id: ID,
      taskId: TASK_ID,
      authorId: ID,
      content: '<p>Hello</p>',
      rawContent: 'Hello',
      mentionUserIds: [],
      createdAt: '2026-11-27T00:00:00.000Z',
      updatedAt: '2026-11-27T00:00:00.000Z',
    };
    client.post.mockResolvedValueOnce({ data: envelope(comment) });
    client.patch.mockResolvedValueOnce({ data: envelope(comment) });
    client.delete.mockResolvedValueOnce({ status: 204 });

    await expect(createComment(TASK_ID, { content: 'Hello' })).resolves.toMatchObject({ id: ID });
    await expect(updateComment(ID, 'Edited')).resolves.toMatchObject({ id: ID });
    await deleteComment(ID);

    expect(client.post).toHaveBeenCalledWith(`/tasks/${TASK_ID}/comments`, { content: 'Hello' });
    expect(client.patch).toHaveBeenCalledWith(`/comments/${ID}`, { content: 'Edited' });
    expect(client.delete).toHaveBeenCalledWith(`/comments/${ID}`);
  });
});
