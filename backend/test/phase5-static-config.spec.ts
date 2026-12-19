import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

function repoFile(relativePath: string): string {
  return readFileSync(resolve(__dirname, '..', '..', relativePath), 'utf8');
}

describe('Phase 5 static proxy configuration', () => {
  it('documents an empty trusted-proxy default and removes the legacy boolean flag', () => {
    const example = repoFile('.env.example');
    expect(example).toContain('TRUSTED_PROXIES=');
    expect(example).not.toContain('TRUST_PROXY=');
  });

  it('validates proxy addresses and applies an explicit Express allow-list', () => {
    const validation = repoFile('backend/src/config/env.validation.ts');
    const setup = repoFile('backend/src/app.setup.ts');
    expect(validation).toContain('TRUSTED_PROXIES?: string[]');
    expect(validation).toContain('@Matches(');
    expect(setup).toContain(
      "app\n    .getHttpAdapter()\n    .getInstance()\n    .set('trust proxy'",
    );
    expect(setup).toContain('config.trustedProxies.length > 0 ? config.trustedProxies : false');
  });

  it('keeps the TLS checklist static and leaves runtime blockers open', () => {
    const checklist = repoFile('docs/PHASE-5-TLS-CHECKLIST.md');
    expect(checklist).toContain('static configuration guidance only');
    expect(checklist).toContain('BLK-10');
    expect(checklist).toContain('BLK-11');
    expect(checklist).toContain('No TLS termination has been performed');
  });
});
