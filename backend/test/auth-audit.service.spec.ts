import { AuthAuditService, type AuthAuditFields } from '../src/common/services/auth-audit.service';
import type { JsonLoggerService } from '../src/common/utils/json-logger.service';

function createHarness() {
  const logger = {
    log: jest.fn(),
    warn: jest.fn(),
    debug: jest.fn(),
  } as unknown as JsonLoggerService;
  const correlation = { getId: jest.fn() };
  return { service: new AuthAuditService(logger, correlation as never), logger, correlation };
}

const logged = (logger: JsonLoggerService): Record<string, unknown> => {
  const call = jest.mocked(logger.log).mock.calls[0];
  expect(call).toBeDefined();
  return JSON.parse(call?.[0] as string) as Record<string, unknown>;
};

describe('AuthAuditService', () => {
  it('emits an action-only entry when no fields are supplied', () => {
    const h = createHarness();

    h.service.record('auth.logout');

    expect(logged(h.logger)).toEqual({
      type: 'audit',
      action: 'auth.logout',
      timestamp: expect.any(String),
    });
  });

  it('emits only whitelisted primitive fields as structured JSON', () => {
    const h = createHarness();

    h.service.record('role.assigned', {
      actorId: 'actor-1',
      userId: 'user-1',
      role: 'super_admin',
      reason: 'admin action',
    });

    const entry = logged(h.logger);
    expect(entry).toEqual({
      type: 'audit',
      action: 'role.assigned',
      timestamp: expect.any(String),
      actorId: 'actor-1',
      userId: 'user-1',
      role: 'super_admin',
      reason: 'admin action',
    });
    expect(new Date(entry.timestamp as string).toISOString()).toBe(entry.timestamp);
    expect(h.logger.log).toHaveBeenCalledWith(expect.any(String), 'AuthAuditService');
  });

  it('includes the active request ID in the audit event', () => {
    const h = createHarness();
    jest.mocked(h.correlation.getId).mockReturnValue('request-123');

    h.service.record('role.updated', { actorId: 'actor-1', targetId: 'role-1' });

    expect(logged(h.logger)).toMatchObject({
      type: 'audit',
      action: 'role.updated',
      requestId: 'request-123',
      actorId: 'actor-1',
      targetId: 'role-1',
    });
  });

  it('drops password, token and other non-whitelisted or non-string fields', () => {
    const h = createHarness();
    const unsafe = {
      userId: 'user-1',
      password: 'super-secret-password',
      passwordHash: 'secret-hash',
      token: 'secret-token',
      accessToken: 'secret-access-token',
      refreshToken: 'secret-refresh-token',
      resetUrl: 'https://example.com/reset?token=secret-token',
      email: 'user@example.com',
      actorId: 42,
      role: { name: 'super_admin' },
      reason: ['not', 'a', 'string'],
    } as unknown as AuthAuditFields;

    h.service.record('auth.login.success', unsafe);

    const entry = logged(h.logger);
    const line = jest.mocked(h.logger.log).mock.calls[0]?.[0] as string;
    expect(entry).toEqual({
      type: 'audit',
      action: 'auth.login.success',
      timestamp: expect.any(String),
      userId: 'user-1',
    });
    expect(entry).not.toHaveProperty('actorId');
    expect(entry).not.toHaveProperty('role');
    expect(entry).not.toHaveProperty('reason');
    for (const secret of [
      'super-secret-password',
      'secret-hash',
      'secret-token',
      'secret-access-token',
      'secret-refresh-token',
      'user@example.com',
    ]) {
      expect(line).not.toContain(secret);
    }
  });

  it('drops whitelisted fields longer than 128 characters and handles an empty field set', () => {
    const h = createHarness();

    h.service.record('auth.logout', {
      actorId: 'x'.repeat(129),
      userId: 'y'.repeat(128),
      reason: '',
    });

    const entry = logged(h.logger);
    expect(entry.actorId).toBeUndefined();
    expect(entry.userId).toBe('y'.repeat(128));
    expect(entry.reason).toBe('');
    expect(Object.keys(entry).sort()).toEqual(['action', 'reason', 'timestamp', 'type', 'userId']);
  });
});
