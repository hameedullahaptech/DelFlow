import type { NextRequest } from 'next/server';
import type { BackendMethod } from '@/lib/server/backend';
import { proxyBff } from '@/lib/server/session';

export const dynamic = 'force-dynamic';

async function handle(request: NextRequest, method: BackendMethod) {
  return proxyBff(request, '/users/me', { method, requireCsrf: method === 'PATCH' });
}

export function GET(request: NextRequest) {
  return handle(request, 'GET');
}

export function PATCH(request: NextRequest) {
  return handle(request, 'PATCH');
}
