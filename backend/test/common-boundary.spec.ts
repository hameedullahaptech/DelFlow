import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

const COMMON_ROOT = join(__dirname, '..', 'src', 'common');

function typescriptFiles(directory: string): string[] {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) return typescriptFiles(path);
    return entry.isFile() && path.endsWith('.ts') ? [path] : [];
  });
}

describe('common/ architectural boundary', () => {
  const files = typescriptFiles(COMMON_ROOT);

  it('finds the common source tree', () => {
    expect(files.length).toBeGreaterThan(0);
  });

  it('does not import from modules/*, health/* or a module-owned permission catalog', () => {
    const forbidden = [
      /from\s+['"][^'"]*(?:\.\.\/)*modules\//,
      /from\s+['"][^'"]*(?:\.\.\/)*health\//,
      /from\s+['"][^'"]*permission\.catalog['"]/,
    ];
    const violations = files.flatMap((file) => {
      const source = readFileSync(file, 'utf8');
      return forbidden
        .filter((pattern) => pattern.test(source))
        .map((pattern) => `${file.replace(/\\/g, '/')}: ${pattern.source}`);
    });

    expect(violations).toEqual([]);
  });

  it('does not declare a CommonModule dependency on a business module', () => {
    const source = readFileSync(join(COMMON_ROOT, 'common.module.ts'), 'utf8');
    expect(source).not.toMatch(/imports\s*:\s*\[[^\]]*Module/);
  });

  it('keeps neutral port provider modules in the worker composition root', () => {
    const source = readFileSync(
      join(__dirname, '..', 'src', 'workers', 'worker.module.ts'),
      'utf8',
    );
    const imports = source.match(/imports\s*:\s*\[([\s\S]*?)\]/)?.[1] ?? '';
    expect(imports).toContain('RedisModule');
    expect(imports).toContain('PermissionsModule');
    expect(imports).toContain('UsersModule');
  });
});
