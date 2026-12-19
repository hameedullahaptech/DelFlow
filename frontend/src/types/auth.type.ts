import type { z } from 'zod';
import type {
  authSessionSchema,
  authTokensSchema,
  authUserSchema,
  forgotPasswordSchema,
  loginSchema,
  resetPasswordSchema,
} from '@/schemas/auth.schema';

export type AuthUser = z.infer<typeof authUserSchema>;
export type AuthTokens = z.infer<typeof authTokensSchema>;
export type AuthSessionData = z.infer<typeof authSessionSchema>;
export type LoginInput = z.infer<typeof loginSchema>;
export type ForgotPasswordInput = z.infer<typeof forgotPasswordSchema>;
export type ResetPasswordInput = z.infer<typeof resetPasswordSchema>;
