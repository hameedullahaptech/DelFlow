'use client';

import { useMutation, useQuery } from '@tanstack/react-query';
import {
  createReportExport,
  downloadReportExport,
  getProjectReportSummary,
  getReportExportStatus,
} from '@/services/reports.service';
import type { CreateReportExportInput, ReportSummaryQuery } from '@/types/report.type';
import { reportsQueryKeys } from './query-keys';

export function useProjectReportSummary(
  projectId: string,
  query: ReportSummaryQuery,
  enabled = true,
) {
  return useQuery({
    queryKey: reportsQueryKeys.summary(projectId, query),
    queryFn: ({ signal }) => getProjectReportSummary(projectId, query, signal),
    enabled: enabled && Boolean(projectId),
    placeholderData: (previous) => previous,
  });
}

export function useCreateReportExport(projectId: string) {
  return useMutation({
    mutationFn: (input: CreateReportExportInput) => createReportExport(projectId, input),
  });
}

export function useReportExportStatus(jobId: string | null, enabled = true) {
  return useQuery({
    queryKey: reportsQueryKeys.exportStatus(jobId ?? 'pending'),
    queryFn: ({ signal }) => getReportExportStatus(jobId as string, signal),
    enabled: enabled && Boolean(jobId),
    refetchInterval: (query) => {
      const status = query.state.data?.status;
      if (!status) return 2000;
      return status === 'completed' || status === 'failed' ? false : 2000;
    },
  });
}

export function useDownloadReportExport() {
  return useMutation({
    mutationFn: (jobId: string) => downloadReportExport(jobId),
  });
}

export function downloadBlob(blob: Blob, fileName: string) {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = fileName;
  document.body.append(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(url);
}
