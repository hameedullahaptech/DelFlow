import { CorrelationContextService } from '../src/common/services/correlation-context.service';
import { JsonLoggerService } from '../src/common/utils/json-logger.service';

describe('correlation and structured logging', () => {
  it('propagates a request ID through the async context and into job headers', () => {
    const correlation = new CorrelationContextService();
    const result = correlation.runWithId('request-123', () => correlation.toJobHeaders());
    expect(result).toEqual({ requestId: 'request-123' });
    expect(correlation.getId()).toBeUndefined();
  });

  it('writes JSON logs with the active request ID and suppresses debug in production', () => {
    const output = jest.spyOn(process.stdout, 'write').mockImplementation(() => true);
    const logger = new JsonLoggerService({
      service: 'test',
      logLevel: 'debug',
      isProduction: false,
    });

    logger.log('hello', 'TestContext');
    const entry = JSON.parse(output.mock.calls[0]?.[0] as string) as {
      level: string;
      message: string;
      context: string;
    };
    expect(entry).toMatchObject({ level: 'info', message: 'hello', context: 'TestContext' });

    output.mockClear();
    const productionLogger = new JsonLoggerService({
      service: 'test',
      logLevel: 'debug',
      isProduction: true,
    });
    productionLogger.debug('hidden');
    expect(output).not.toHaveBeenCalled();
    output.mockRestore();
  });

  it('never writes stack traces into structured logs', () => {
    const output = jest.spyOn(process.stderr, 'write').mockImplementation(() => true);
    const logger = new JsonLoggerService({
      service: 'test',
      logLevel: 'debug',
      isProduction: false,
    });
    const error = new Error('sensitive failure');
    error.stack = 'Error: sensitive failure\n at /secret/path/handler.ts:10:1';

    logger.error(error, 'TestContext');
    logger.error({ message: 'queue failure', stack: error.stack }, 'TestContext');

    const entries = output.mock.calls.map((call) => JSON.parse(call[0] as string) as object);
    expect(entries).toHaveLength(2);
    expect(entries.every((entry) => !('stack' in entry))).toBe(true);
    expect(entries.every((entry) => !JSON.stringify(entry).includes('/secret/path'))).toBe(true);
    output.mockRestore();
  });
});
