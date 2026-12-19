import type { NextRequest } from 'next/server';
import { proxyBff } from '@/lib/server/session';

export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  return proxyBff(request, '/health/ready', { withAuth: false });
}
