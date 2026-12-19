export type ReportExportFormat = 'csv' | 'pdf';
export type ReportExportStatus = 'waiting' | 'active' | 'completed' | 'failed' | 'delayed';

export interface ReportPeriod {
  from: string;
  to: string;
}

export interface ReportTotals {
  tasks: number;
  completed: number;
  open: number;
  overdue: number;
  completionRate: number;
}

export interface ReportCompletionPoint {
  date: string;
  completed: number;
  created: number;
  remaining: number;
}

export interface ReportBurndownPoint {
  date: string;
  remaining: number;
  ideal: number;
}

export interface ReportWorkloadItem {
  userId: string | null;
  name: string;
  open: number;
  inProgress: number;
  overdue: number;
  total: number;
}

export interface ReportOverdueTask {
  id: string;
  title: string;
  dueDate: string | null;
  status: 'todo' | 'in_progress' | 'in_review' | 'done';
  priority: 'low' | 'medium' | 'high' | 'urgent';
  assigneeId: string | null;
  assigneeName: string | null;
}

export interface ProjectReportSummary {
  projectId: string;
  period: ReportPeriod;
  totals: ReportTotals;
  completionOverTime: ReportCompletionPoint[];
  burndown: ReportBurndownPoint[];
  workload: ReportWorkloadItem[];
  overdueTasks: ReportOverdueTask[];
  history: {
    statusTransitionsAvailable: boolean;
    note: string;
  };
}

export interface ReportSummaryQuery {
  from: string;
  to: string;
}

export interface CreateReportExportInput {
  format: ReportExportFormat;
  from?: string;
  to?: string;
  status?: 'all' | 'todo' | 'in_progress' | 'in_review' | 'done';
  priority?: 'all' | 'low' | 'medium' | 'high' | 'urgent';
  assigneeId?: string | null;
}

export interface ReportExportJob {
  jobId: string;
  status: ReportExportStatus;
  format: ReportExportFormat;
  requestedAt: string;
  downloadUrl: string | null;
}

export interface ReportExportStatusData {
  jobId: string;
  status: ReportExportStatus;
  format: ReportExportFormat;
  projectId: string;
  requestedAt: string;
  completedAt: string | null;
  rowCount: number | null;
  downloadUrl: string | null;
  errorMessage: string | null;
}
