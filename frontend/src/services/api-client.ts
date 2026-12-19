import axios, { AxiosError, type AxiosInstance } from 'axios';
import { CSRF_HEADER } from '@/lib/session.constants';
import type { ApiFailure } from '@/types/api.type';
import { apiErrorSchema } from '@/schemas/common.schema';
import { ensureCsrfToken, readCsrfCookie } from './csrf.service';

const BFF_BASE_URL = '/api';

function createRequestId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `browser-${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

export class ApiClientError extends Error {
  readonly statusCode: number;
  readonly path?: string;
  readonly requestId?: string;

  constructor(failure: ApiFailure) {
    super(Array.isArray(failure.message) ? failure.message.join(', ') : failure.message);
    this.name = 'ApiClientError';
    this.statusCode = failure.statusCode;
    this.path = failure.path;
    this.requestId = failure.requestId;
  }
}

export const apiClient: AxiosInstance = axios.create({
  baseURL: BFF_BASE_URL,
  timeout: 12_000,
  withCredentials: true,
  // Do not pin Content-Type here: axios must keep multipart boundaries intact
  // for FormData uploads and adds application/json itself for object payloads.
  headers: {
    Accept: 'application/json',
  },
});

apiClient.interceptors.request.use(async (config) => {
  config.headers.set('x-request-id', createRequestId());
  const method = config.method?.toLowerCase() ?? 'get';
  if (!['get', 'head', 'options'].includes(method)) {
    await ensureCsrfToken();
    const token = readCsrfCookie();
    if (token) config.headers.set(CSRF_HEADER, token);
  }
  return config;
});

apiClient.interceptors.response.use(
  (response) => response,
  (error: AxiosError<unknown>) => {
    const parsed = apiErrorSchema.safeParse(error.response?.data);
    if (parsed.success) return Promise.reject(new ApiClientError(parsed.data));
    if (error.code === 'ECONNABORTED') {
      return Promise.reject(new Error('The API request timed out. Please try again.'));
    }
    return Promise.reject(new Error('Unable to reach the API. Please try again.'));
  },
);
