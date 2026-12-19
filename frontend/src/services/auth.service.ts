import { authCallbackDataSchema, authUserSchema } from '@/schemas/auth.schema';
import { messageDataSchema } from '@/schemas/common.schema';
import type {
  AuthUser,
  ForgotPasswordInput,
  LoginInput,
  ResetPasswordInput,
} from '@/types/auth.type';
import { apiClient } from './api-client';
import { ensureCsrfToken } from './csrf.service';
import { parseApiEnvelope } from './envelope';

export async function login(input: LoginInput): Promise<AuthUser> {
  await ensureCsrfToken();
  const response = await apiClient.post('/auth/login', input);
  return parseApiEnvelope(response.data, authCallbackDataSchema).user;
}

export async function logout(): Promise<void> {
  await ensureCsrfToken();
  await apiClient.post('/auth/logout', {});
}

export async function refreshSession(): Promise<AuthUser> {
  await ensureCsrfToken();
  const response = await apiClient.post('/auth/refresh', {});
  return parseApiEnvelope(response.data, authCallbackDataSchema).user;
}

export async function forgotPassword(input: ForgotPasswordInput): Promise<string> {
  await ensureCsrfToken();
  const response = await apiClient.post('/auth/forgot-password', input);
  return parseApiEnvelope(response.data, messageDataSchema).message;
}

export async function resetPassword(input: ResetPasswordInput): Promise<string> {
  await ensureCsrfToken();
  const response = await apiClient.post('/auth/reset-password', input);
  return parseApiEnvelope(response.data, messageDataSchema).message;
}

export async function getCurrentUser(): Promise<AuthUser> {
  const response = await apiClient.get('/auth/me');
  return parseApiEnvelope(response.data, authUserSchema);
}
