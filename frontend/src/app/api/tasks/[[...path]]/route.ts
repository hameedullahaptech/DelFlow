import type { NextRequest } from 'next/server';
import { catchAllBackendPath } from '@/lib/server/route-path';
import { bffErrorResponse, proxyBff, proxyBffMultipart } from '@/lib/server/session';
import type { BackendMethod } from '@/lib/server/backend';

export const dynamic = 'force-dynamic';

interface RouteContext {
  params: Promise<{ path?: string[] }>;
}

async function handle(request: NextRequest, context: RouteContext, method: BackendMethod) {
  const { path } = await context.params;
  const backendPath = catchAllBackendPath('/tasks', path);
  if (!backendPath) return bffErrorResponse(400, 'Invalid task path.', request.nextUrl.pathname);
  if (
    method === 'POST' &&
    (request.headers.get('content-type') ?? '').includes('multipart/form-data')
  ) {
    return proxyBffMultipart(request, backendPath);
  }
  return proxyBff(request, backendPath, { method, requireCsrf: method !== 'GET' });
}

export function GET(request: NextRequest, context: RouteContext) {
  return handle(request, context, 'GET');
}

export function POST(request: NextRequest, context: RouteContext) {
  return handle(request, context, 'POST');
}

export function PATCH(request: NextRequest, context: RouteContext) {
  return handle(request, context, 'PATCH');
}

export function DELETE(request: NextRequest, context: RouteContext) {
  return handle(request, context, 'DELETE');
}
