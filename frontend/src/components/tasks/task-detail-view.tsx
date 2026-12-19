'use client';

import { useState, type FormEvent } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowLeft, Download, Paperclip, Trash2 } from 'lucide-react';
import { ActivityTimeline } from '@/components/activity/activity-timeline';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { ConfirmationDialog } from '@/components/ui/confirmation-dialog';
import { EmptyState } from '@/components/ui/empty-state';
import { ErrorAlert } from '@/components/ui/error-alert';
import { FormField } from '@/components/ui/form';
import { Input } from '@/components/ui/input';
import { Select } from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import {
  useAttachmentDownload,
  useAttachments,
  useDeleteAttachment,
  useUploadAttachments,
} from '@/hooks/use-attachments';
import {
  useComments,
  useCreateComment,
  useDeleteComment,
  useUpdateComment,
} from '@/hooks/use-comments';
import { useAuth } from '@/hooks/use-auth';
import { useTaskActivity } from '@/hooks/use-activity';
import { useDeleteTask, useProjectMembers, useTask, useUpdateTask } from '@/hooks/use-projects';
import { useToast } from '@/hooks/use-toast';
import { errorMessage } from '@/lib/errors';
import type { Comment } from '@/types/comment.type';
import type { ProjectMember } from '@/types/project.type';
import type { Task, TaskPriority, TaskStatus, UpdateTaskInput } from '@/types/task.type';

const STATUSES: TaskStatus[] = ['todo', 'in_progress', 'in_review', 'done'];
const PRIORITIES: TaskPriority[] = ['low', 'medium', 'high', 'urgent'];
const EDIT_WINDOW_MS = 15 * 60 * 1000;

function label(value: string): string {
  return value.replaceAll('_', ' ').replace(/\b\w/g, (char) => char.toUpperCase());
}

function formatBytes(value: string): string {
  const bytes = Number(value);
  if (!Number.isFinite(bytes)) return `${value} B`;
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function CommentCard({
  comment,
  currentUserId,
  canManage,
  onEdit,
  onDelete,
  pending,
}: {
  comment: Comment;
  currentUserId?: string;
  canManage: boolean;
  onEdit: (comment: Comment) => void;
  onDelete: (comment: Comment) => void;
  pending: boolean;
}) {
  const own = comment.authorId === currentUserId;
  const withinWindow = Date.now() - new Date(comment.createdAt).getTime() <= EDIT_WINDOW_MS;
  return (
    <li className="space-y-2 border-b pb-4 last:border-0" aria-label="Comment">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
        <span>{new Date(comment.createdAt).toLocaleString()}</span>
        {own || canManage ? (
          <div className="flex gap-2">
            {own && withinWindow ? (
              <Button variant="ghost" size="sm" onClick={() => onEdit(comment)}>
                Edit
              </Button>
            ) : null}
            {(own && withinWindow) || canManage ? (
              <Button
                variant="ghost"
                size="sm"
                disabled={pending}
                onClick={() => onDelete(comment)}
              >
                Delete
              </Button>
            ) : null}
          </div>
        ) : null}
      </div>
      <div className="break-words text-sm" dangerouslySetInnerHTML={{ __html: comment.content }} />
    </li>
  );
}

export function TaskDetailView({ projectId, taskId }: { projectId: string; taskId: string }) {
  const router = useRouter();
  const { can, user } = useAuth();
  const { notify } = useToast();
  const task = useTask(taskId);
  const members = useProjectMembers(projectId);
  const comments = useComments(taskId);
  const attachments = useAttachments(taskId);
  const activity = useTaskActivity(taskId, 1, 20);
  const updateTask = useUpdateTask(taskId, projectId);
  const deleteTask = useDeleteTask(projectId);
  const createComment = useCreateComment(taskId);
  const updateComment = useUpdateComment(taskId);
  const deleteComment = useDeleteComment(taskId);
  const upload = useUploadAttachments(taskId);
  const removeAttachment = useDeleteAttachment(taskId);
  const download = useAttachmentDownload();

  const [details, setDetails] = useState<UpdateTaskInput | null>(null);
  const [commentDraft, setCommentDraft] = useState('');
  const [commentError, setCommentError] = useState<string | null>(null);
  const [editingComment, setEditingComment] = useState<Comment | null>(null);
  const [deleteCommentTarget, setDeleteCommentTarget] = useState<Comment | null>(null);
  const [deleteTaskOpen, setDeleteTaskOpen] = useState(false);
  const [deleteAttachmentTarget, setDeleteAttachmentTarget] = useState<string | null>(null);
  const [files, setFiles] = useState<File[]>([]);
  const [progress, setProgress] = useState(0);

  const role = members.data?.find((member) => member.userId === user?.id)?.role;
  const canManage = role === 'owner' || role === 'manager';
  const canWrite =
    can('tasks:update') && (role === 'owner' || role === 'manager' || role === 'contributor');
  const canComment =
    can('comments:create') && (role === 'owner' || role === 'manager' || role === 'contributor');
  const canUpload =
    can('attachments:create') && (role === 'owner' || role === 'manager' || role === 'contributor');

  function startEdit(current: Task) {
    setDetails({
      title: current.title,
      description: current.description ?? '',
      status: current.status,
      priority: current.priority,
      assigneeId: current.assigneeId,
      dueDate: current.dueDate ? current.dueDate.slice(0, 10) : null,
    });
  }

  async function saveDetails(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!details) return;
    try {
      await updateTask.mutateAsync({
        ...details,
        description: details.description?.trim() || null,
      });
      notify({ title: 'Task updated', variant: 'success' });
      setDetails(null);
    } catch (error) {
      notify({
        title: 'Update failed',
        description: errorMessage(error, 'Please try again.'),
        variant: 'error',
      });
    }
  }

  async function submitComment(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const content = commentDraft.trim();
    if (!content || content.length > 5000) {
      setCommentError('Comments must contain between 1 and 5000 characters.');
      return;
    }
    try {
      await createComment.mutateAsync({ content });
      setCommentDraft('');
      setCommentError(null);
    } catch (error) {
      notify({
        title: 'Comment failed',
        description: errorMessage(error, 'Please try again.'),
        variant: 'error',
      });
    }
  }

  async function saveComment(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!editingComment) return;
    try {
      await updateComment.mutateAsync({ id: editingComment.id, content: commentDraft.trim() });
      setEditingComment(null);
      setCommentDraft('');
    } catch (error) {
      notify({
        title: 'Edit failed',
        description: errorMessage(error, 'Please try again.'),
        variant: 'error',
      });
    }
  }

  async function confirmDeleteComment() {
    if (!deleteCommentTarget) return;
    try {
      await deleteComment.mutateAsync(deleteCommentTarget.id);
      setDeleteCommentTarget(null);
    } catch (error) {
      notify({
        title: 'Delete failed',
        description: errorMessage(error, 'Please try again.'),
        variant: 'error',
      });
    }
  }

  async function confirmDeleteTask() {
    try {
      await deleteTask.mutateAsync(taskId);
      notify({ title: 'Task deleted', variant: 'success' });
      setDeleteTaskOpen(false);
      router.push(`/projects/${projectId}`);
    } catch (error) {
      notify({
        title: 'Delete failed',
        description: errorMessage(error, 'Please try again.'),
        variant: 'error',
      });
    }
  }

  async function submitFiles(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (files.length === 0) return;
    try {
      await upload.mutateAsync({
        files,
        onProgress: setProgress,
      });
      notify({
        title: 'Files uploaded',
        description: `${files.length} attachment(s)`,
        variant: 'success',
      });
      setFiles([]);
      setProgress(0);
      const input = document.getElementById('attachment-files') as HTMLInputElement | null;
      if (input) input.value = '';
    } catch (error) {
      notify({
        title: 'Upload failed',
        description: errorMessage(error, 'Please try again.'),
        variant: 'error',
      });
    }
  }

  async function downloadAttachment(id: string) {
    try {
      const result = await download.mutateAsync(id);
      window.location.assign(result.downloadUrl);
    } catch (error) {
      notify({
        title: 'Download failed',
        description: errorMessage(error, 'Please try again.'),
        variant: 'error',
      });
    }
  }

  async function confirmDeleteAttachment() {
    if (!deleteAttachmentTarget) return;
    try {
      await removeAttachment.mutateAsync(deleteAttachmentTarget);
      setDeleteAttachmentTarget(null);
    } catch (error) {
      notify({
        title: 'Delete failed',
        description: errorMessage(error, 'Please try again.'),
        variant: 'error',
      });
    }
  }

  function insertMention(member: ProjectMember) {
    const token = `@[${member.firstName} ${member.lastName}](${member.userId})`;
    setCommentDraft(
      (current) => `${current}${current && !current.endsWith(' ') ? ' ' : ''}${token} `,
    );
  }

  if (task.isPending) {
    return (
      <div className="space-y-4" aria-busy="true" aria-label="Loading task">
        <Skeleton className="h-10 w-64" />
        <Skeleton className="h-64 w-full" />
      </div>
    );
  }

  if (task.isError || !task.data) {
    return (
      <ErrorAlert
        message={errorMessage(task.error, 'Unable to load this task.')}
        onRetry={() => void task.refetch()}
      />
    );
  }

  const current = task.data;
  const memberOptions = members.data ?? [];
  const uploaderName = (uploadedBy: string) => {
    const member = memberOptions.find((item) => item.userId === uploadedBy);
    return member ? `${member.firstName} ${member.lastName}` : 'Team member';
  };

  return (
    <div id="main-content" className="space-y-6">
      <Button asChild variant="ghost" size="sm">
        <Link href={`/projects/${projectId}`}>
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          Back to project
        </Link>
      </Button>

      <Card>
        <CardHeader className="flex flex-row flex-wrap items-start justify-between gap-4">
          <div className="space-y-2">
            <h1 className="text-2xl font-semibold tracking-tight">{current.title}</h1>
            <div className="flex flex-wrap gap-2">
              <Badge>{label(current.status)}</Badge>
              <Badge variant={current.priority === 'urgent' ? 'destructive' : 'secondary'}>
                {label(current.priority)}
              </Badge>
              {current.completedAt ? <Badge variant="success">Completed</Badge> : null}
            </div>
          </div>
          <div className="flex gap-2">
            {canWrite && !details ? (
              <Button variant="outline" onClick={() => startEdit(current)}>
                Edit task
              </Button>
            ) : null}
            {can('tasks:delete') && (canManage || current.createdBy === user?.id) ? (
              <Button variant="destructive" onClick={() => setDeleteTaskOpen(true)}>
                Delete
              </Button>
            ) : null}
          </div>
        </CardHeader>
        <CardContent>
          {details ? (
            <form className="space-y-4" onSubmit={(event) => void saveDetails(event)}>
              <FormField id="edit-task-title" label="Title" required>
                <Input
                  id="edit-task-title"
                  value={details.title ?? ''}
                  onChange={(event) =>
                    setDetails((value) => ({ ...(value ?? {}), title: event.target.value }))
                  }
                />
              </FormField>
              <FormField id="edit-task-description" label="Description">
                <textarea
                  id="edit-task-description"
                  className="min-h-24 w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                  value={details.description ?? ''}
                  onChange={(event) =>
                    setDetails((value) => ({ ...(value ?? {}), description: event.target.value }))
                  }
                />
              </FormField>
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                <FormField id="edit-task-status" label="Status">
                  <Select
                    id="edit-task-status"
                    value={details.status}
                    onChange={(event) =>
                      setDetails((value) => ({
                        ...(value ?? {}),
                        status: event.target.value as TaskStatus,
                      }))
                    }
                  >
                    {STATUSES.map((status) => (
                      <option key={status} value={status}>
                        {label(status)}
                      </option>
                    ))}
                  </Select>
                </FormField>
                <FormField id="edit-task-priority" label="Priority">
                  <Select
                    id="edit-task-priority"
                    value={details.priority}
                    onChange={(event) =>
                      setDetails((value) => ({
                        ...(value ?? {}),
                        priority: event.target.value as TaskPriority,
                      }))
                    }
                  >
                    {PRIORITIES.map((priority) => (
                      <option key={priority} value={priority}>
                        {label(priority)}
                      </option>
                    ))}
                  </Select>
                </FormField>
                <FormField id="edit-task-assignee" label="Assignee">
                  <Select
                    id="edit-task-assignee"
                    value={details.assigneeId ?? ''}
                    onChange={(event) =>
                      setDetails((value) => ({
                        ...(value ?? {}),
                        assigneeId: event.target.value || null,
                      }))
                    }
                  >
                    <option value="">Unassigned</option>
                    {memberOptions.map((member) => (
                      <option key={member.userId} value={member.userId}>
                        {member.firstName} {member.lastName}
                      </option>
                    ))}
                  </Select>
                </FormField>
                <FormField id="edit-task-due" label="Due date">
                  <Input
                    id="edit-task-due"
                    type="date"
                    value={details.dueDate ?? ''}
                    onChange={(event) =>
                      setDetails((value) => ({
                        ...(value ?? {}),
                        dueDate: event.target.value || null,
                      }))
                    }
                  />
                </FormField>
              </div>
              <div className="flex gap-2">
                <Button type="submit" disabled={updateTask.isPending}>
                  Save task
                </Button>
                <Button type="button" variant="outline" onClick={() => setDetails(null)}>
                  Cancel
                </Button>
              </div>
            </form>
          ) : (
            <dl className="grid gap-4 text-sm sm:grid-cols-2">
              <div>
                <dt className="text-muted-foreground">Description</dt>
                <dd className="mt-1 whitespace-pre-wrap">{current.description ?? '—'}</dd>
              </div>
              <div>
                <dt className="text-muted-foreground">Assignee</dt>
                <dd className="mt-1">
                  {memberOptions.find((member) => member.userId === current.assigneeId)
                    ?.firstName ?? 'Unassigned'}
                </dd>
              </div>
              <div>
                <dt className="text-muted-foreground">Due date</dt>
                <dd className="mt-1">
                  {current.dueDate ? new Date(current.dueDate).toLocaleDateString() : '—'}
                </dd>
              </div>
              <div>
                <dt className="text-muted-foreground">Created</dt>
                <dd className="mt-1">{new Date(current.createdAt).toLocaleString()}</dd>
              </div>
            </dl>
          )}
        </CardContent>
      </Card>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Comments</CardTitle>
            <CardDescription>Sanitized Markdown with real project-member mentions.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            {canComment ? (
              <form
                className="space-y-3"
                onSubmit={(event) =>
                  void (editingComment ? saveComment(event) : submitComment(event))
                }
              >
                <FormField
                  id="comment-content"
                  label={editingComment ? 'Edit comment' : 'Add a comment'}
                  error={commentError ?? undefined}
                >
                  <textarea
                    id="comment-content"
                    className="min-h-28 w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                    maxLength={5000}
                    value={commentDraft}
                    onChange={(event) => {
                      setCommentDraft(event.target.value);
                      setCommentError(null);
                    }}
                  />
                </FormField>
                <div className="flex flex-wrap items-center gap-2">
                  <Select
                    aria-label="Insert a mention"
                    value=""
                    onChange={(event) => {
                      const member = memberOptions.find(
                        (item) => item.userId === event.target.value,
                      );
                      if (member) insertMention(member);
                    }}
                  >
                    <option value="">Insert @mention</option>
                    {memberOptions.map((member) => (
                      <option key={member.userId} value={member.userId}>
                        {member.firstName} {member.lastName}
                      </option>
                    ))}
                  </Select>
                  <Button
                    type="submit"
                    disabled={createComment.isPending || updateComment.isPending}
                  >
                    {editingComment ? 'Save comment' : 'Post comment'}
                  </Button>
                  {editingComment ? (
                    <Button
                      type="button"
                      variant="outline"
                      onClick={() => {
                        setEditingComment(null);
                        setCommentDraft('');
                      }}
                    >
                      Cancel
                    </Button>
                  ) : null}
                </div>
              </form>
            ) : null}

            {comments.isError ? (
              <ErrorAlert
                message={errorMessage(comments.error, 'Unable to load comments.')}
                onRetry={() => void comments.refetch()}
              />
            ) : null}
            {comments.data && comments.data.items.length === 0 ? (
              <EmptyState title="No comments" description="Start the discussion." />
            ) : null}
            {comments.data && comments.data.items.length > 0 ? (
              <ul className="space-y-4">
                {comments.data.items.map((comment) => (
                  <CommentCard
                    key={comment.id}
                    comment={comment}
                    currentUserId={user?.id}
                    canManage={canManage}
                    pending={deleteComment.isPending}
                    onEdit={(target) => {
                      setEditingComment(target);
                      setCommentDraft(target.rawContent);
                    }}
                    onDelete={setDeleteCommentTarget}
                  />
                ))}
              </ul>
            ) : null}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Attachments</CardTitle>
            <CardDescription>Up to 10 files per upload, 25 MB each.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            {canUpload ? (
              <form className="space-y-3" onSubmit={(event) => void submitFiles(event)}>
                <FormField id="attachment-files" label="Choose files">
                  <Input
                    id="attachment-files"
                    type="file"
                    multiple
                    onChange={(event) => setFiles(Array.from(event.target.files ?? []))}
                  />
                </FormField>
                {progress > 0 ? (
                  <div
                    className="h-2 w-full overflow-hidden rounded bg-muted"
                    role="progressbar"
                    aria-valuenow={progress}
                    aria-valuemin={0}
                    aria-valuemax={100}
                  >
                    <div className="h-full bg-primary" style={{ width: `${progress}%` }} />
                  </div>
                ) : null}
                <Button type="submit" disabled={files.length === 0 || upload.isPending}>
                  <Paperclip className="h-4 w-4" aria-hidden="true" />
                  {upload.isPending ? 'Uploading…' : 'Upload'}
                </Button>
              </form>
            ) : null}

            {attachments.isError ? (
              <ErrorAlert
                message={errorMessage(attachments.error, 'Unable to load attachments.')}
                onRetry={() => void attachments.refetch()}
              />
            ) : null}
            {attachments.data && attachments.data.items.length === 0 ? (
              <EmptyState
                title="No attachments"
                description="Upload documents or images for this task."
              />
            ) : null}
            {attachments.data && attachments.data.items.length > 0 ? (
              <ul className="space-y-3">
                {attachments.data.items.map((item) => (
                  <li
                    key={item.id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-md border p-3"
                  >
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium">{item.fileName}</p>
                      <p className="text-xs text-muted-foreground">
                        {formatBytes(item.sizeBytes)} · {uploaderName(item.uploadedBy)}
                      </p>
                    </div>
                    <div className="flex gap-2">
                      {can('attachments:read') ? (
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => void downloadAttachment(item.id)}
                          disabled={download.isPending}
                        >
                          <Download className="h-4 w-4" aria-hidden="true" />
                          Download
                        </Button>
                      ) : null}
                      {can('attachments:delete') && (canManage || item.uploadedBy === user?.id) ? (
                        <Button
                          variant="ghost"
                          size="sm"
                          aria-label={`Delete ${item.fileName}`}
                          onClick={() => setDeleteAttachmentTarget(item.id)}
                        >
                          <Trash2 className="h-4 w-4" aria-hidden="true" />
                        </Button>
                      ) : null}
                    </div>
                  </li>
                ))}
              </ul>
            ) : null}
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Task activity</CardTitle>
          <CardDescription>Status, priority, assignment, and comment history</CardDescription>
        </CardHeader>
        <CardContent>
          <ActivityTimeline
            items={activity.data?.items ?? []}
            isPending={activity.isPending}
            isError={activity.isError}
            message={errorMessage(activity.error, 'Unable to load task activity.')}
            onRetry={() => void activity.refetch()}
            emptyDescription="Changes to this task will appear here."
          />
        </CardContent>
      </Card>

      <ConfirmationDialog
        open={deleteTaskOpen}
        title="Delete this task?"
        description={`${current.title} and its comments and attachments will be soft-deleted.`}
        confirmLabel="Delete task"
        pending={deleteTask.isPending}
        onConfirm={() => void confirmDeleteTask()}
        onCancel={() => setDeleteTaskOpen(false)}
      />
      <ConfirmationDialog
        open={Boolean(deleteCommentTarget)}
        title="Delete this comment?"
        description="The comment will be hidden from the task discussion."
        confirmLabel="Delete comment"
        pending={deleteComment.isPending}
        onConfirm={() => void confirmDeleteComment()}
        onCancel={() => setDeleteCommentTarget(null)}
      />
      <ConfirmationDialog
        open={Boolean(deleteAttachmentTarget)}
        title="Delete this attachment?"
        description="The file will be removed after a short cleanup delay."
        confirmLabel="Delete attachment"
        pending={removeAttachment.isPending}
        onConfirm={() => void confirmDeleteAttachment()}
        onCancel={() => setDeleteAttachmentTarget(null)}
      />
    </div>
  );
}
