import type { Metadata } from 'next';
import { ProjectDetailView } from '@/components/projects/project-detail-view';

export const metadata: Metadata = { title: 'Project · DelFlow' };

export default async function ProjectPage({ params }: { params: Promise<{ projectId: string }> }) {
  const { projectId } = await params;
  return <ProjectDetailView projectId={projectId} />;
}
