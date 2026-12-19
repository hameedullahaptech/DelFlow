import type { z } from 'zod';
import type { permissionSchema } from '@/schemas/permission.schema';

export type Permission = z.infer<typeof permissionSchema>;
