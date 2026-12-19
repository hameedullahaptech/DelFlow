export const COOKIE_NAMES = {
  access: 'delflow_access',
  refresh: 'delflow_refresh',
  csrf: 'delflow_csrf',
} as const;

export const ACCESS_TOKEN_MAX_AGE = 900;
export const REFRESH_TOKEN_MAX_AGE = 604_800;
export const CSRF_TOKEN_MAX_AGE = 604_800;
export const CSRF_HEADER = 'x-csrf-token';
export const CSRF_ROUTE = '/api/auth/csrf';
export const BFF_BASE_URL = '/api';
