import type { DependencyHealthResult } from '../common/contracts/health.contract';

export type DependencyHealth = DependencyHealthResult;

export interface HealthReport {
  status: 'ok' | 'degraded';
  appName: string;
  environment: string;
  version: string;
  uptimeSeconds: number;
  timestamp: string;
  checks: {
    database: DependencyHealth;
    redis: DependencyHealth;
    queue: DependencyHealth;
  };
}
