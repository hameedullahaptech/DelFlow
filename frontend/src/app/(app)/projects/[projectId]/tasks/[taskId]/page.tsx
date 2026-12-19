import type { Metadata } from 'next';
import { TaskDetailView } from '@/components/tasks/task-detail-view';

export const metadata: Metadata = { title: 'Task · DelFlow' };

export default async function TaskPage({
  params,
}: {
  params: Promise<{ projectId: string; taskId: string }>;
}) {
  const { projectId, taskId } = await params;
  return <TaskDetailView projectId={projectId} taskId={taskId} />;
}
