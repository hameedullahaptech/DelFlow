import { z } from 'zod';

export const themeSettingSchema = z.enum(['system', 'light', 'dark']);
export const taskViewSettingSchema = z.enum(['list', 'board']);
export const pageSizeSettingSchema = z.union([z.literal(20), z.literal(50), z.literal(100)]);

export const settingsPayloadSchema = z.object({
  notifications: z.object({
    emailEnabled: z.boolean(),
    inAppEnabled: z.boolean(),
    dueSoonReminders: z.boolean(),
  }),
  theme: themeSettingSchema,
  defaults: z.object({
    taskView: taskViewSettingSchema,
    pageSize: pageSizeSettingSchema,
  }),
});

export const settingsResponseSchema = z.object({
  scope: z.enum(['user', 'system']),
  settings: settingsPayloadSchema,
});

export const updateSettingsSchema = z.object({
  notifications: z
    .object({
      emailEnabled: z.boolean().optional(),
      inAppEnabled: z.boolean().optional(),
      dueSoonReminders: z.boolean().optional(),
    })
    .optional(),
  theme: themeSettingSchema.optional(),
  defaults: z
    .object({
      taskView: taskViewSettingSchema.optional(),
      pageSize: pageSizeSettingSchema.optional(),
    })
    .optional(),
});
