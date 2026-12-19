import { render, screen, waitFor } from '@testing-library/react';
import { QueryProvider } from '@/providers/query-provider';
import { HealthStatus } from '@/components/shared/health-status';
import { getHealth } from '@/services/health.service';
import type { HealthData } from '@/types/health.type';

jest.mock('@/services/health.service', () => ({ getHealth: jest.fn() }));

const mockedGetHealth = jest.mocked(getHealth);

const healthy: HealthData = {
  status: 'ok',
  appName: 'DelFlow',
  environment: 'test',
  version: '0.1.0',
  uptimeSeconds: 12,
  timestamp: new Date().toISOString(),
  checks: {
    database: { status: 'up', responseTimeMs: 3 },
    redis: { status: 'up', responseTimeMs: 1 },
    queue: { status: 'up', responseTimeMs: 1 },
  },
};

describe('HealthStatus', () => {
  beforeEach(() => {
    mockedGetHealth.mockReset();
  });

  it('renders dependency status returned by the backend service', async () => {
    mockedGetHealth.mockResolvedValue(healthy);
    render(
      <QueryProvider>
        <HealthStatus />
      </QueryProvider>,
    );

    expect(screen.getByLabelText(/loading platform health/i)).toBeInTheDocument();
    expect(await screen.findByText('Operational')).toBeInTheDocument();
    expect(screen.getByText('PostgreSQL')).toBeInTheDocument();
    expect(screen.getByText('Redis')).toBeInTheDocument();
    expect(screen.getByText('Queue')).toBeInTheDocument();
    expect(screen.getAllByText('Connected')).toHaveLength(3);
    expect(mockedGetHealth).toHaveBeenCalledTimes(1);
  });

  it('shows a retry action when the API check fails', async () => {
    mockedGetHealth.mockRejectedValue(new Error('API unreachable'));
    render(
      <QueryProvider>
        <HealthStatus />
      </QueryProvider>,
    );

    expect(await screen.findByText('API unreachable', {}, { timeout: 4000 })).toBeInTheDocument();
    await waitFor(() => expect(screen.getByRole('button', { name: /retry/i })).toBeInTheDocument());
  });
});
