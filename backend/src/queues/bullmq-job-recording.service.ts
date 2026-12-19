import { Injectable } from '@nestjs/common';
import { JobStatus, Prisma } from '@prisma/client';
import { PrismaService } from '../database/prisma/prisma.service';
import { jobRecordKey } from '../common/utils/job-redaction';

export interface JobRecordInput {
  queueName: string;
  jobId: string;
  jobName: string;
  status: JobStatus;
  payload: Record<string, unknown>;
  replayPayload?: Record<string, unknown>;
  result?: Record<string, unknown> | null;
  error?: string | null;
  attemptsMade?: number;
}

export interface FailedJobRecord {
  id: string;
  queueName: string;
  jobId: string;
  jobName: string;
  status: JobStatus;
  payload: Record<string, unknown>;
  error: string | null;
  attemptsMade: number;
  retriedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface ReplayableJobRecord extends FailedJobRecord {
  replayPayload: Record<string, unknown> | null;
}

@Injectable()
export class BullMQJobRecordingService {
  constructor(private readonly prisma: PrismaService) {}

  async record(input: JobRecordInput): Promise<void> {
    const bullmqJobId = jobRecordKey(input.queueName, input.jobId);
    const data = {
      queueName: input.queueName,
      jobName: input.jobName.slice(0, 200),
      status: input.status,
      payload: input.payload as Prisma.InputJsonValue,
      result: input.result ? (input.result as Prisma.InputJsonValue) : Prisma.JsonNull,
      error: input.error?.slice(0, 2000) ?? null,
      attemptsMade: input.attemptsMade ?? 0,
    };
    await this.prisma.bullMQJobRecord.upsert({
      where: { bullmqJobId },
      create: {
        ...data,
        bullmqJobId,
        ...(input.replayPayload
          ? { replayPayload: input.replayPayload as Prisma.InputJsonValue }
          : {}),
      },
      // Replay data is captured once at enqueue time and never overwritten by
      // later lifecycle transitions.
      update: data,
    });
  }

  async findById(id: string): Promise<ReplayableJobRecord | null> {
    const record = await this.prisma.bullMQJobRecord.findUnique({ where: { id } });
    if (!record) return null;
    return {
      id: record.id,
      queueName: record.queueName,
      jobId: record.bullmqJobId.slice(record.queueName.length + 1),
      jobName: record.jobName,
      status: record.status,
      payload: record.payload as Record<string, unknown>,
      replayPayload: record.replayPayload as Record<string, unknown> | null,
      error: record.error,
      attemptsMade: record.attemptsMade,
      retriedAt: record.retriedAt,
      createdAt: record.createdAt,
      updatedAt: record.updatedAt,
    };
  }

  async listFailed(
    queueName?: string,
    limit = 50,
  ): Promise<{ items: FailedJobRecord[]; total: number }> {
    const where = {
      status: JobStatus.failed,
      ...(queueName ? { queueName } : {}),
    };
    const [items, total] = await this.prisma.$transaction([
      this.prisma.bullMQJobRecord.findMany({
        where,
        orderBy: { updatedAt: 'desc' },
        take: Math.min(Math.max(limit, 1), 100),
      }),
      this.prisma.bullMQJobRecord.count({ where }),
    ]);
    return {
      items: items.map((record) => ({
        id: record.id,
        queueName: record.queueName,
        jobId: record.bullmqJobId.slice(record.queueName.length + 1),
        jobName: record.jobName,
        status: record.status,
        payload: record.payload as Record<string, unknown>,
        error: record.error?.slice(0, 500) ?? null,
        attemptsMade: record.attemptsMade,
        retriedAt: record.retriedAt,
        createdAt: record.createdAt,
        updatedAt: record.updatedAt,
      })),
      total,
    };
  }

  async markRetried(id: string): Promise<void> {
    await this.prisma.bullMQJobRecord.update({
      where: { id },
      data: { retriedAt: new Date(), status: JobStatus.waiting, error: null },
    });
  }
}
