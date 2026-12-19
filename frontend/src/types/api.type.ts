export interface ApiSuccess<T> {
  statusCode: number;
  data: T;
  requestId: string;
  timestamp: string;
  meta?: Record<string, unknown>;
}

export interface ApiFailure {
  statusCode: number;
  message: string | string[];
  error?: string;
  path?: string;
  requestId?: string;
  timestamp?: string;
}
