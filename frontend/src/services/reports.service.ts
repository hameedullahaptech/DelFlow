import {
  projectReportSummarySchema,
  reportExportJobSchema,
  reportExportStatusDataSchema,
} from '@/schemas/report.schema';
import type {
  CreateReportExportInput,
  ProjectReportSummary,
  ReportExportJob,
  ReportExportStatusData,
  ReportSummaryQuery,
} from '@/types/report.type';
import { apiClient } from './api-client';
import { ensureCsrfToken } from './csrf.service';
import { parseApiEnvelope } from './envelope';

export async function getProjectReportSummary(
  projectId: string,
  query: ReportSummaryQuery,
  signal?: AbortSignal,
): Promise<ProjectReportSummary> {
  const response = await apiClient.get(
    `/projects/${encodeURIComponent(projectId)}/reports/summary`,
    {
      params: query,
      signal,
    },
  );
  return parseApiEnvelope(response.data, projectReportSummarySchema);
}

export async function createReportExport(
  projectId: string,
  input: CreateReportExportInput,
): Promise<ReportExportJob> {
  await ensureCsrfToken();
  const response = await apiClient.post(
    `/projects/${encodeURIComponent(projectId)}/reports/export`,
    input,
  );
  return parseApiEnvelope(response.data, reportExportJobSchema);
}

export async function getReportExportStatus(
  jobId: string,
  signal?: AbortSignal,
): Promise<ReportExportStatusData> {
  const response = await apiClient.get(`/reports/exports/${encodeURIComponent(jobId)}`, { signal });
  return parseApiEnvelope(response.data, reportExportStatusDataSchema);
}

export async function downloadReportExport(
  jobId: string,
): Promise<{ blob: Blob; fileName: string; contentType: string }> {
  const response = await apiClient.get(`/reports/exports/${encodeURIComponent(jobId)}/download`, {
    responseType: 'blob',
  });
  const disposition = String(response.headers['content-disposition'] ?? '');
  const match = disposition.match(/filename="?([^";]+)"?/i);
  const fileName = match?.[1] ?? `report-export-${jobId}`;
  const contentType = String(response.headers['content-type'] ?? 'application/octet-stream');
  return { blob: response.data as Blob, fileName, contentType };
}
