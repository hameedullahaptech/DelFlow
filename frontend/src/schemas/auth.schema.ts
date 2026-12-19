import { z } from 'zod';
import { apiEnvelopeSchema } from './common.schema';

export const PASSWORD_POLICY_MESSAGE =
  'Password must be at least 8 characters and include an uppercase letter, a lowercase letter and a number';

export const passwordSchema = z
  .string()
  .min(8, 'Password must be at least 8 characters')
  .regex(/^(?=.*[a-z])(?=.*[A-Z])(?=.*\d).{8,}$/, PASSWORD_POLICY_MESSAGE);

export const loginSchema = z.object({
  email: z.string().min(1, 'Email is required').email('Enter a valid email address'),
  password: z.string().min(1, 'Password is required'),
});

export const forgotPasswordSchema = z.object({
  email: z.string().min(1, 'Email is required').email('Enter a valid email address'),
});

export const resetPasswordSchema = z
  .object({
    token: z.string().uuid('Enter a valid reset token'),
    password: passwordSchema,
    confirmPassword: z.string().optional(),
  })
  .refine((values) => !values.confirmPassword || values.password === values.confirmPassword, {
    message: 'Passwords do not match',
    path: ['confirmPassword'],
  });

export const authUserSchema = z.object({
  id: z.string().uuid(),
  email: z.string().email(),
  firstName: z.string(),
  lastName: z.string(),
  roles: z.array(z.string()),
  permissions: z.array(z.string()),
});

export const authTokensSchema = z.object({
  accessToken: z.string(),
  refreshToken: z.string(),
  expiresIn: z.number().int().positive(),
  tokenType: z.string(),
});

export const authSessionSchema = z.object({
  tokens: authTokensSchema,
  user: authUserSchema,
});

export const authCallbackDataSchema = z.object({ user: authUserSchema });
export const authResponseSchema = apiEnvelopeSchema(authSessionSchema);
export const authUserResponseSchema = apiEnvelopeSchema(authUserSchema);
export const authCallbackResponseSchema = apiEnvelopeSchema(authCallbackDataSchema);
