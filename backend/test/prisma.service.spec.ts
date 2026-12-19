import { PrismaService } from '../src/database/prisma/prisma.service';

function createService(queryRaw: jest.Mock): PrismaService {
  const service = Object.create(PrismaService.prototype) as PrismaService;
  Object.assign(service, { $queryRaw: queryRaw });
  return service;
}

describe('PrismaService', () => {
  it('reports a healthy database when SELECT 1 succeeds', async () => {
    const service = createService(jest.fn().mockResolvedValue([{ ok: 1 }]));
    await expect(service.checkHealth()).resolves.toMatchObject({ status: 'up' });
  });

  it('returns a sanitized down status when the query fails', async () => {
    const service = createService(jest.fn().mockRejectedValue(new Error('password=secret')));
    const result = await service.checkHealth();
    expect(result.status).toBe('down');
    expect(result.error).toBe('Database connection unavailable');
    expect(JSON.stringify(result)).not.toContain('secret');
  });

  it('rejects an unexpected health query result', async () => {
    const service = createService(jest.fn().mockResolvedValue([]));
    await expect(service.checkHealth()).resolves.toMatchObject({ status: 'down' });
  });
});
