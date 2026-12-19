import { readdirSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import type { Config } from 'jest';

function listServiceFiles(directory: string): string[] {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const absolute = join(directory, entry.name);
    if (entry.isDirectory()) return listServiceFiles(absolute);
    return entry.name.endsWith('.service.ts')
      ? [`src/${relative(resolve(__dirname, 'src'), absolute).replace(/\\/g, '/')}`]
      : [];
  });
}

const threshold = { statements: 80, branches: 80, functions: 80, lines: 80 };
const serviceThresholds: Record<string, typeof threshold> = Object.fromEntries(
  listServiceFiles(resolve(__dirname, 'src')).map((file) => [file, threshold]),
);

const config: Config = {
  moduleFileExtensions: ['ts', 'js', 'json'],
  rootDir: '.',
  testRegex: '.*\\.spec\\.ts$',
  testPathIgnorePatterns: ['/node_modules/', '/dist/', '/test/e2e/'],
  transform: {
    '^.+\\.ts$': ['ts-jest', { tsconfig: 'tsconfig.json' }],
  },
  setupFiles: ['<rootDir>/test/setup-env.ts'],
  collectCoverageFrom: ['src/**/*.ts', '!src/main.ts', '!src/workers/main.ts'],
  clearMocks: true,
  coverageThreshold: {
    global: {},
    ...serviceThresholds,
    'src/modules/email/email.service.ts': {
      statements: 80,
      branches: 80,
      functions: 80,
      lines: 80,
    },
    'src/modules/email/email-queue.service.ts': {
      statements: 80,
      branches: 80,
      functions: 80,
      lines: 80,
    },
    'src/modules/notification/notification.service.ts': {
      statements: 80,
      branches: 80,
      functions: 80,
      lines: 80,
    },
    'src/modules/notification/reminder-scheduler.service.ts': {
      statements: 80,
      branches: 80,
      functions: 80,
      lines: 80,
    },
    'src/modules/activity/activity.service.ts': {
      statements: 80,
      branches: 80,
      functions: 80,
      lines: 80,
    },
    'src/modules/dashboard/dashboard.service.ts': {
      statements: 80,
      branches: 80,
      functions: 80,
      lines: 80,
    },
    'src/modules/audit/audit.service.ts': {
      statements: 80,
      branches: 80,
      functions: 80,
      lines: 80,
    },
    'src/modules/jobs/jobs.service.ts': {
      statements: 80,
      branches: 80,
      functions: 80,
      lines: 80,
    },
    'src/queues/bullmq-job-recording.service.ts': {
      statements: 80,
      branches: 80,
      functions: 80,
      lines: 80,
    },
    'src/queues/queue-registry.service.ts': {
      statements: 80,
      branches: 80,
      functions: 80,
      lines: 80,
    },
    'src/queues/worker-manager.service.ts': {
      statements: 80,
      branches: 80,
      functions: 80,
      lines: 80,
    },
    'src/events/event-bus.service.ts': {
      statements: 80,
      branches: 80,
      functions: 80,
      lines: 80,
    },
    'src/workers/cron-registration.service.ts': {
      statements: 80,
      branches: 80,
      functions: 80,
      lines: 80,
    },
  },
};

export default config;
