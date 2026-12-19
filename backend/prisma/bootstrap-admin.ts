import { PrismaClient } from '@prisma/client';
import { hash } from 'bcryptjs';
import { createInterface, type Interface } from 'node:readline/promises';
import { stdin as input, stdout as output } from 'node:process';
import { BCRYPT_COST, PASSWORD_PATTERN } from '../src/common/constants/password.constants';
import { seedPermissionsAndRoles } from '../src/modules/permissions/permission.seed';
import { SUPER_ADMIN_ROLE } from '../src/modules/permissions/permission.catalog';

const prisma = new PrismaClient();
let prompt: Interface | undefined;

function env(name: string): string | undefined {
  const value = process.env[name]?.trim();
  return value ? value : undefined;
}

function readPassword(): Promise<string> {
  if (!input.isTTY) {
    throw new Error(
      'BOOTSTRAP_ADMIN_PASSWORD is required when the command is not run from an interactive terminal',
    );
  }
  output.write('Bootstrap admin password: ');
  return new Promise<string>((resolve, reject) => {
    let value = '';
    const previousRawMode = input.isRaw;
    input.setRawMode(true);
    input.resume();
    const cleanup = (): void => {
      input.off('data', onData);
      input.setRawMode(previousRawMode);
      input.pause();
      output.write('\n');
    };
    const onData = (chunk: Buffer): void => {
      const text = chunk.toString('utf8');
      if (text === '\u0003') {
        cleanup();
        reject(new Error('Bootstrap cancelled'));
        return;
      }
      if (text === '\r' || text === '\n') {
        cleanup();
        resolve(value);
        return;
      }
      if (text === '\u007f' || text === '\b') {
        value = value.slice(0, -1);
      } else if (!text.startsWith('\u001b')) {
        value += text;
      }
    };
    input.on('data', onData);
  });
}

async function ask(name: string, envName: string, fallback?: string): Promise<string> {
  const supplied = env(envName);
  if (supplied !== undefined) return supplied;
  if (!input.isTTY) {
    if (fallback !== undefined) return fallback;
    throw new Error(`${envName} is required when the command is not run interactively`);
  }
  prompt ??= createInterface({ input, output });
  const answer = (await prompt.question(`${name}${fallback ? ` [${fallback}]` : ''}: `)).trim();
  return answer || fallback || '';
}

async function main(): Promise<void> {
  const email = (await ask('Bootstrap admin email', 'BOOTSTRAP_ADMIN_EMAIL')).toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw new Error('A valid BOOTSTRAP_ADMIN_EMAIL is required');
  }

  const password = env('BOOTSTRAP_ADMIN_PASSWORD') ?? (await readPassword());
  if (!PASSWORD_PATTERN.test(password)) {
    throw new Error('Bootstrap password does not satisfy the configured password policy');
  }

  const firstName = await ask('First name', 'BOOTSTRAP_ADMIN_FIRST_NAME', 'Bootstrap');
  const lastName = await ask('Last name', 'BOOTSTRAP_ADMIN_LAST_NAME', 'Administrator');
  const rounds = Number(process.env.BCRYPT_ROUNDS ?? BCRYPT_COST);
  if (!Number.isInteger(rounds) || rounds < 4 || rounds > 16) {
    throw new Error('BCRYPT_ROUNDS must be an integer between 4 and 16');
  }

  await seedPermissionsAndRoles(prisma);
  const role = await prisma.role.findUniqueOrThrow({ where: { name: SUPER_ADMIN_ROLE } });
  const existing = await prisma.user.findUnique({ where: { email } });

  if (existing) {
    if (existing.deletedAt !== null || !existing.isActive) {
      throw new Error('The requested bootstrap account exists but is unavailable');
    }
    await prisma.userRole.upsert({
      where: { userId_roleId: { userId: existing.id, roleId: role.id } },
      update: {},
      create: { userId: existing.id, roleId: role.id },
    });
    output.write(`Bootstrap admin already exists; super_admin role verified: ${email}\n`);
    return;
  }

  const passwordHash = await hash(password, rounds);
  const created = await prisma.user.create({
    data: {
      email,
      passwordHash,
      firstName,
      lastName,
      timezone: 'UTC',
      roles: { create: { roleId: role.id } },
    },
    select: { id: true },
  });
  output.write(`Bootstrap admin created with super_admin role: ${email} (${created.id})\n`);
  output.write('Store the password securely; it is never printed by this command.\n');
}

main()
  .catch((error: unknown) => {
    console.error(
      'Bootstrap admin command failed:',
      error instanceof Error ? error.message : 'Unknown error',
    );
    process.exitCode = 1;
  })
  .finally(async () => {
    prompt?.close();
    await prisma.$disconnect();
  });
