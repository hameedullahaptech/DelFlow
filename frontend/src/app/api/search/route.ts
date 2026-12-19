import type { NextRequest } from 'next/server';
import { proxyBff } from '@/lib/server/session';

export const dynamic = 'force-dynamic';

export function GET(request: NextRequest) {
  return proxyBff(request, '/search', { method: 'GET', requireCsrf: false });
}
