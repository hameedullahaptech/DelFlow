'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import { ArrowLeft, Download, FileDown } from 'lucide-react';
import { BarChart } from '@/components/charts/bar-chart';
import { BurndownChart } from '@/components/charts/burndown-chart';
import { LineChart } from '@/components/charts/line-chart';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { EmptyState } from '@/components/ui/empty-state';
import { ErrorAlert } from '@/components/ui/error-alert';
import { Input } from '@/components/ui/input';
import { Select } from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import {
  downloadBlob,
  useCreateReportExport,
  useDownloadReportExport,
  useProjectReportSummary,
  useReportExportStatus,
} from '@/hooks/use-reports';
import { useToast } from '@/hooks/use-toast';
import { errorMessage } from '@/lib/errors';
import type { CreateReportExportInput, ReportExportFormat } from '@/types/report.type';

function isoDate(d: Date) {
  return d.toISOString().slice(0, 10);
}
function defaultFrom() {
  const d = new Date();
  d.setDate(d.getDate() - 14);
  return isoDate(d);
}

export function ReportsView({ projectId }: { projectId: string }) {
  const { notify } = useToast();
  const [from, setFrom] = useState(defaultFrom());
  const [to, setTo] = useState(isoDate(new Date()));
  const [applied, setApplied] = useState({ from: defaultFrom(), to: isoDate(new Date()) });
  const [format, setFormat] = useState<ReportExportFormat>('csv');
  const [status, setStatus] = useState<NonNullable<CreateReportExportInput['status']>>('all');
  const [priority, setPriority] = useState<NonNullable<CreateReportExportInput['priority']>>('all');
  const [assigneeId, setAssigneeId] = useState('');
  const [jobId, setJobId] = useState<string | null>(null);

  const summary = useProjectReportSummary(projectId, applied);
  const createExport = useCreateReportExport(projectId);
  const exportStatus = useReportExportStatus(jobId, Boolean(jobId));
  const download = useDownloadReportExport();

  const completionData = useMemo(
    () =>
      (summary.data?.completionOverTime ?? []).map((p) => ({
        date: p.date,
        completed: p.completed,
        created: p.created,
      })),
    [summary.data],
  );
  const workloadData = useMemo(
    () => (summary.data?.workload ?? []).map((w) => ({ label: w.name, value: w.total })),
    [summary.data],
  );

  async function onExport() {
    try {
      const job = await createExport.mutateAsync({
        format,
        from: applied.from,
        to: applied.to,
        status,
        priority,
        assigneeId: assigneeId || undefined,
      });
      setJobId(job.jobId);
      notify({
        title: 'Export requested',
        description: `Job ${job.jobId} is ${job.status}.`,
        variant: 'success',
      });
    } catch (error) {
      notify({
        title: 'Export failed',
        description: errorMessage(error, 'Please try again.'),
        variant: 'error',
      });
    }
  }

  async function onDownload() {
    if (!jobId) return;
    try {
      const file = await download.mutateAsync(jobId);
      downloadBlob(file.blob, file.fileName);
      notify({ title: 'Download started', variant: 'success' });
    } catch (error) {
      notify({
        title: 'Download failed',
        description: errorMessage(error, 'Please try again.'),
        variant: 'error',
      });
    }
  }

  const exportDone = exportStatus.data?.status === 'completed';
  const exportFailed = exportStatus.data?.status === 'failed';

  return (
    <div id="main-content" className="space-y-6">
      <header className="space-y-3">
        <Button asChild variant="ghost" size="sm">
          <Link href={`/projects/${projectId}`}>
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            Back to project
          </Link>
        </Button>
        <div>
          <h1 className="text-3xl font-semibold tracking-tight">Reports</h1>
          <p className="text-sm text-muted-foreground">Project summary, workload, and exports.</p>
        </div>
      </header>

      <Card>
        <CardHeader>
          <CardTitle>Filters</CardTitle>
          <CardDescription>Select a reporting period and export filters.</CardDescription>
        </CardHeader>
        <CardContent>
          <form
            className="grid gap-4 sm:grid-cols-2 lg:grid-cols-6"
            onSubmit={(e) => {
              e.preventDefault();
              if (from && to) setApplied({ from, to });
            }}
          >
            <label className="space-y-1 text-sm">
              <span className="font-medium">From</span>
              <Input
                type="date"
                value={from}
                onChange={(e) => setFrom(e.target.value)}
                aria-label="From date"
              />
            </label>
            <label className="space-y-1 text-sm">
              <span className="font-medium">To</span>
              <Input
                type="date"
                value={to}
                onChange={(e) => setTo(e.target.value)}
                aria-label="To date"
              />
            </label>
            <label className="space-y-1 text-sm">
              <span className="font-medium">Status</span>
              <Select
                value={status}
                onChange={(e) =>
                  setStatus(e.target.value as NonNullable<CreateReportExportInput['status']>)
                }
                aria-label="Export status filter"
              >
                <option value="all">All</option>
                <option value="todo">Todo</option>
                <option value="in_progress">In progress</option>
                <option value="in_review">In review</option>
                <option value="done">Done</option>
              </Select>
            </label>
            <label className="space-y-1 text-sm">
              <span className="font-medium">Priority</span>
              <Select
                value={priority}
                onChange={(e) =>
                  setPriority(e.target.value as NonNullable<CreateReportExportInput['priority']>)
                }
                aria-label="Export priority filter"
              >
                <option value="all">All</option>
                <option value="low">Low</option>
                <option value="medium">Medium</option>
                <option value="high">High</option>
                <option value="urgent">Urgent</option>
              </Select>
            </label>
            <label className="space-y-1 text-sm">
              <span className="font-medium">Assignee ID</span>
              <Input
                value={assigneeId}
                onChange={(e) => setAssigneeId(e.target.value)}
                placeholder="Optional UUID"
                aria-label="Export assignee ID"
              />
            </label>
            <div className="flex items-end">
              <Button type="submit" className="w-full">
                Apply
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>

      {summary.isPending ? (
        <div aria-busy="true" aria-label="Loading report">
          <Skeleton className="h-40 w-full" />
          <Skeleton className="h-64 w-full" />
        </div>
      ) : null}
      {summary.isError ? (
        <ErrorAlert
          message={errorMessage(summary.error, 'Unable to load report summary.')}
          onRetry={() => void summary.refetch()}
        />
      ) : null}

      {summary.data ? (
        <>
          <section aria-label="Summary stats" className="grid gap-4 sm:grid-cols-2 xl:grid-cols-5">
            {[
              ['Tasks', summary.data.totals.tasks],
              ['Completed', summary.data.totals.completed],
              ['Open', summary.data.totals.open],
              ['Overdue', summary.data.totals.overdue],
              ['Completion rate', `${summary.data.totals.completionRate}%`],
            ].map(([label, value]) => (
              <Card key={String(label)}>
                <CardContent className="p-4">
                  <p className="text-sm text-muted-foreground">{label}</p>
                  <p className="mt-2 text-2xl font-semibold">{value}</p>
                </CardContent>
              </Card>
            ))}
          </section>

          <div className="grid gap-6 xl:grid-cols-2">
            <Card>
              <CardHeader>
                <CardTitle>Task completion</CardTitle>
                <CardDescription>Created vs completed over time.</CardDescription>
              </CardHeader>
              <CardContent>
                {completionData.length ? (
                  <LineChart data={completionData} ariaLabel="Task completion over time chart" />
                ) : (
                  <EmptyState
                    title="No completion data"
                    description="No task activity in this period."
                  />
                )}
              </CardContent>
            </Card>
            <Card>
              <CardHeader>
                <CardTitle>Burndown</CardTitle>
                <CardDescription>Remaining work against ideal burndown.</CardDescription>
              </CardHeader>
              <CardContent>
                {summary.data.burndown.length ? (
                  <BurndownChart data={summary.data.burndown} ariaLabel="Burndown chart" />
                ) : (
                  <EmptyState
                    title="No burndown data"
                    description="No burndown points available."
                  />
                )}
              </CardContent>
            </Card>
          </div>

          <div className="grid gap-6 xl:grid-cols-2">
            <Card>
              <CardHeader>
                <CardTitle>Workload per member</CardTitle>
                <CardDescription>Open, in progress, overdue and total tasks.</CardDescription>
              </CardHeader>
              <CardContent>
                {summary.data.workload.length ? (
                  <div className="space-y-4">
                    <BarChart data={workloadData} ariaLabel="Workload per member chart" />
                    <Table aria-label="Workload table">
                      <TableHeader>
                        <TableRow>
                          <TableHead>Member</TableHead>
                          <TableHead>Open</TableHead>
                          <TableHead>In progress</TableHead>
                          <TableHead>Overdue</TableHead>
                          <TableHead>Total</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {summary.data.workload.map((w) => (
                          <TableRow key={w.userId ?? w.name}>
                            <TableCell>{w.name}</TableCell>
                            <TableCell>{w.open}</TableCell>
                            <TableCell>{w.inProgress}</TableCell>
                            <TableCell>{w.overdue}</TableCell>
                            <TableCell>{w.total}</TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  </div>
                ) : (
                  <EmptyState
                    title="No workload data"
                    description="No member workload in this period."
                  />
                )}
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle>Overdue tasks</CardTitle>
                <CardDescription>Tasks requiring attention.</CardDescription>
              </CardHeader>
              <CardContent>
                {summary.data.overdueTasks.length ? (
                  <Table aria-label="Overdue tasks">
                    <TableHeader>
                      <TableRow>
                        <TableHead>Title</TableHead>
                        <TableHead>Due</TableHead>
                        <TableHead>Status</TableHead>
                        <TableHead>Priority</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {summary.data.overdueTasks.map((t) => (
                        <TableRow key={t.id}>
                          <TableCell>
                            {t.title}
                            <div className="text-xs text-muted-foreground">
                              {t.assigneeName ?? 'Unassigned'}
                            </div>
                          </TableCell>
                          <TableCell>{t.dueDate ?? '?'}</TableCell>
                          <TableCell>
                            <Badge variant="outline">{t.status}</Badge>
                          </TableCell>
                          <TableCell>
                            <Badge
                              variant={
                                t.priority === 'urgent' || t.priority === 'high'
                                  ? 'destructive'
                                  : 'secondary'
                              }
                            >
                              {t.priority}
                            </Badge>
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                ) : (
                  <EmptyState
                    title="No overdue tasks"
                    description="Nothing is overdue in this period."
                  />
                )}
              </CardContent>
            </Card>
          </div>

          <Card>
            <CardHeader>
              <CardTitle>Export</CardTitle>
              <CardDescription>
                Request a CSV or PDF export and download when ready.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="flex flex-wrap items-end gap-3">
                <label className="space-y-1 text-sm">
                  <span className="font-medium">Format</span>
                  <Select
                    value={format}
                    onChange={(e) => setFormat(e.target.value as ReportExportFormat)}
                    aria-label="Export format"
                  >
                    <option value="csv">CSV</option>
                    <option value="pdf">PDF</option>
                  </Select>
                </label>
                <Button onClick={() => void onExport()} disabled={createExport.isPending}>
                  <FileDown className="h-4 w-4" aria-hidden="true" />
                  {createExport.isPending ? 'Requesting...' : 'Request export'}
                </Button>
                {jobId ? (
                  <Button
                    variant="outline"
                    onClick={() => void onDownload()}
                    disabled={!exportDone || download.isPending}
                  >
                    <Download className="h-4 w-4" aria-hidden="true" />
                    {download.isPending ? 'Downloading...' : 'Download'}
                  </Button>
                ) : null}
              </div>
              {jobId ? (
                <div className="rounded-md border p-3 text-sm" aria-live="polite">
                  <p>
                    <span className="font-medium">Job:</span> {jobId}
                  </p>
                  <p>
                    <span className="font-medium">Status:</span>{' '}
                    {exportStatus.data?.status ?? 'checking...'}
                  </p>
                  {exportStatus.data?.rowCount != null ? (
                    <p>
                      <span className="font-medium">Rows:</span> {exportStatus.data.rowCount}
                    </p>
                  ) : null}
                  {exportFailed ? (
                    <p className="text-destructive">
                      {exportStatus.data?.errorMessage ?? 'Export failed.'}
                    </p>
                  ) : null}
                  {!exportDone && !exportFailed ? (
                    <p className="text-muted-foreground">Polling export status...</p>
                  ) : null}
                </div>
              ) : null}
              {!summary.data.history.statusTransitionsAvailable ? (
                <p className="text-xs text-muted-foreground">{summary.data.history.note}</p>
              ) : null}
            </CardContent>
          </Card>
        </>
      ) : null}
    </div>
  );
}
