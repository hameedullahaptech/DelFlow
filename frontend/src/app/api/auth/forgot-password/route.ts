import type { NextRequest } from 'next/server';
import { proxyBff } from '@/lib/server/session';

export const dynamic = 'force-dynamic';

export async function POST(request: NextRequest) {
  return proxyBff(request, '/auth/forgot-password', {
    method: 'POST',
    requireCsrf: true,
    withAuth: false,
  });
}
