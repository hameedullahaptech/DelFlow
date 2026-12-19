import type { z } from 'zod';
import type { healthDataSchema } from '@/schemas/health.schema';

export type HealthData = z.infer<typeof healthDataSchema>;
export type DependencyStatus = HealthData['checks']['database'];
