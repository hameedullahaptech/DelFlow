import {
  attachmentSchema,
  createCommentSchema,
  createProjectSchema,
  createTaskSchema,
  projectListSchema,
  taskStatusSchema,
} from '@/schemas/phase2.schema';

const ID = '4bc92b78-d39c-48a9-858f-d89aae422722';

describe('Phase 2 client validation schemas', () => {
  it('accepts valid task creation values and rejects invalid enums, dates and lengths', () => {
    expect(
      createTaskSchema.safeParse({
        title: '  Ship Phase 2  ',
        description: 'Implement the requested scope',
        status: 'todo',
        priority: 'high',
        assigneeId: ID,
        dueDate: '2026-12-31',
      }).success,
    ).toBe(true);

    expect(createTaskSchema.safeParse({ title: 'x'.repeat(256) }).success).toBe(false);
    expect(createTaskSchema.safeParse({ title: 'Task', dueDate: '12/31/2026' }).success).toBe(
      false,
    );
    expect(createTaskSchema.safeParse({ title: 'Task', status: 'blocked' }).success).toBe(false);
    expect(taskStatusSchema.safeParse('done').success).toBe(true);
  });

  it('enforces comment and project input limits', () => {
    expect(createCommentSchema.safeParse({ content: 'Hello @[Ada](' + ID + ')' }).success).toBe(
      true,
    );
    expect(createCommentSchema.safeParse({ content: '' }).success).toBe(false);
    expect(createCommentSchema.safeParse({ content: 'x'.repeat(5001) }).success).toBe(false);
    expect(createProjectSchema.safeParse({ name: 'Project' }).success).toBe(true);
    expect(createProjectSchema.safeParse({ name: 'x'.repeat(201) }).success).toBe(false);
    expect(
      createProjectSchema.safeParse({ name: 'Project', description: 'x'.repeat(2000) }).success,
    ).toBe(true);
    expect(
      createProjectSchema.safeParse({ name: 'Project', description: 'x'.repeat(2001) }).success,
    ).toBe(false);
  });

  it('validates API list and attachment payload shapes', () => {
    const projectList = {
      items: [
        {
          id: ID,
          name: 'Apollo',
          description: null,
          status: 'active',
          ownerId: ID,
          createdAt: '2026-11-27T00:00:00.000Z',
          updatedAt: '2026-11-27T00:00:00.000Z',
        },
      ],
      meta: { total: 1, page: 1, pageSize: 20 },
    };
    expect(projectListSchema.safeParse(projectList).success).toBe(true);
    expect(
      projectListSchema.safeParse({
        ...projectList,
        items: [{ ...projectList.items[0], status: 'paused' }],
      }).success,
    ).toBe(false);

    expect(
      attachmentSchema.safeParse({
        id: ID,
        taskId: ID,
        uploadedBy: ID,
        fileName: 'report.pdf',
        mimeType: 'application/pdf',
        sizeBytes: '20',
        createdAt: '2026-11-27T00:00:00.000Z',
      }).success,
    ).toBe(true);
  });
});
