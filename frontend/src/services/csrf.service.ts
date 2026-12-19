import { CSRF_HEADER, CSRF_ROUTE } from '@/lib/session.constants';

export function readCsrfCookie(): string | null {
  if (typeof document === 'undefined') return null;
  const match = document.cookie
    .split(';')
    .map((entry) => entry.trim())
    .find((entry) => entry.startsWith('delflow_csrf='));
  if (!match) return null;
  const value = match.slice('delflow_csrf='.length);
  return value ? decodeURIComponent(value) : null;
}

export async function ensureCsrfToken(): Promise<string> {
  const existing = readCsrfCookie();
  if (existing) return existing;

  const response = await fetch(CSRF_ROUTE, { credentials: 'same-origin' });
  if (!response.ok) throw new Error('Unable to initialize CSRF protection.');
  const payload = (await response.json()) as { csrfToken?: string };
  if (!payload.csrfToken) throw new Error('Unable to initialize CSRF protection.');
  return payload.csrfToken;
}

export function csrfHeaders(): Record<string, string> {
  const token = readCsrfCookie();
  return token ? { [CSRF_HEADER]: token } : {};
}
