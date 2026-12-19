import { BadRequestException, Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { CorrelationContextService } from '../../common/services/correlation-context.service';
import { PrismaService } from '../../database/prisma/prisma.service';
import { createDomainEvent, DOMAIN_EVENTS } from '../../events/domain-events';
import { EventBusService } from '../../events/event-bus.service';
import {
  SETTINGS_PAGE_SIZES,
  SETTINGS_TASK_VIEWS,
  SETTINGS_THEMES,
  SETTING_KEYS,
  type SettingKey,
  type SettingPatchEntry,
  type SettingsDocument,
  type UpdateSettingsDto,
} from './dto/settings.dto';

const SYSTEM_ENTITY_ID = '00000000-0000-4000-8000-000000000000';
const ALL_KEYS: readonly string[] = Object.values(SETTING_KEYS);

interface SettingRow {
  key: string;
  value: Prisma.JsonValue;
}

function defaultSettings(): SettingsDocument {
  return {
    notifications: {
      emailEnabled: true,
      inAppEnabled: true,
      dueSoonReminders: true,
    },
    theme: 'system',
    defaults: {
      taskView: 'list',
      pageSize: 20,
    },
  };
}

export function isSettingKey(value: string): value is SettingKey {
  return ALL_KEYS.includes(value);
}

/** Server-side typed whitelist. No secret-looking key can pass this boundary. */
export function isValidSettingValue(key: SettingKey, value: unknown): boolean {
  switch (key) {
    case SETTING_KEYS.EMAIL_ENABLED:
    case SETTING_KEYS.IN_APP_ENABLED:
    case SETTING_KEYS.DUE_SOON_REMINDERS:
      return typeof value === 'boolean';
    case SETTING_KEYS.THEME:
      return typeof value === 'string' && (SETTINGS_THEMES as readonly string[]).includes(value);
    case SETTING_KEYS.TASK_VIEW:
      return (
        typeof value === 'string' && (SETTINGS_TASK_VIEWS as readonly string[]).includes(value)
      );
    case SETTING_KEYS.PAGE_SIZE:
      return (
        typeof value === 'number' && (SETTINGS_PAGE_SIZES as readonly number[]).includes(value)
      );
    default:
      return false;
  }
}

function applyValue(document: SettingsDocument, key: string, value: unknown): void {
  if (!isSettingKey(key) || !isValidSettingValue(key, value)) return;
  switch (key) {
    case SETTING_KEYS.EMAIL_ENABLED:
      document.notifications.emailEnabled = value as boolean;
      break;
    case SETTING_KEYS.IN_APP_ENABLED:
      document.notifications.inAppEnabled = value as boolean;
      break;
    case SETTING_KEYS.DUE_SOON_REMINDERS:
      document.notifications.dueSoonReminders = value as boolean;
      break;
    case SETTING_KEYS.THEME:
      document.theme = value as SettingsDocument['theme'];
      break;
    case SETTING_KEYS.TASK_VIEW:
      document.defaults.taskView = value as SettingsDocument['defaults']['taskView'];
      break;
    case SETTING_KEYS.PAGE_SIZE:
      document.defaults.pageSize = value as SettingsDocument['defaults']['pageSize'];
      break;
  }
}

function valueFor(
  document: SettingsDocument,
  key: SettingKey,
):
  | boolean
  | SettingsDocument['theme']
  | SettingsDocument['defaults']['taskView']
  | SettingsDocument['defaults']['pageSize'] {
  switch (key) {
    case SETTING_KEYS.EMAIL_ENABLED:
      return document.notifications.emailEnabled;
    case SETTING_KEYS.IN_APP_ENABLED:
      return document.notifications.inAppEnabled;
    case SETTING_KEYS.DUE_SOON_REMINDERS:
      return document.notifications.dueSoonReminders;
    case SETTING_KEYS.THEME:
      return document.theme;
    case SETTING_KEYS.TASK_VIEW:
      return document.defaults.taskView;
    case SETTING_KEYS.PAGE_SIZE:
      return document.defaults.pageSize;
  }
}

function flattenPatch(patch: UpdateSettingsDto): SettingPatchEntry[] {
  const entries: SettingPatchEntry[] = [];
  const notifications = patch.notifications;
  if (notifications?.emailEnabled !== undefined) {
    entries.push({ key: SETTING_KEYS.EMAIL_ENABLED, value: notifications.emailEnabled });
  }
  if (notifications?.inAppEnabled !== undefined) {
    entries.push({ key: SETTING_KEYS.IN_APP_ENABLED, value: notifications.inAppEnabled });
  }
  if (notifications?.dueSoonReminders !== undefined) {
    entries.push({ key: SETTING_KEYS.DUE_SOON_REMINDERS, value: notifications.dueSoonReminders });
  }
  if (patch.theme !== undefined) {
    entries.push({ key: SETTING_KEYS.THEME, value: patch.theme });
  }
  if (patch.defaults?.taskView !== undefined) {
    entries.push({ key: SETTING_KEYS.TASK_VIEW, value: patch.defaults.taskView });
  }
  if (patch.defaults?.pageSize !== undefined) {
    entries.push({ key: SETTING_KEYS.PAGE_SIZE, value: patch.defaults.pageSize });
  }
  return entries;
}

@Injectable()
export class SettingsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly events: EventBusService,
    private readonly correlation: CorrelationContextService,
  ) {}

  async getUserSettings(userId: string): Promise<SettingsDocument> {
    return this.read('user', userId);
  }

  async getSystemSettings(): Promise<SettingsDocument> {
    return this.read('system', null);
  }

  async updateUserSettings(
    userId: string,
    patch: UpdateSettingsDto,
    actorId: string,
  ): Promise<SettingsDocument> {
    return this.update('user', userId, patch, actorId);
  }

  async updateSystemSettings(patch: UpdateSettingsDto, actorId: string): Promise<SettingsDocument> {
    return this.update('system', null, patch, actorId);
  }

  private async read(scope: 'user' | 'system', userId: string | null): Promise<SettingsDocument> {
    const rows = await this.prisma.setting.findMany({
      where: { scope, userId: scope === 'user' ? userId : null },
      select: { key: true, value: true },
      take: 100,
    });
    const document = defaultSettings();
    for (const row of rows as SettingRow[]) applyValue(document, row.key, row.value);
    return document;
  }

  private async update(
    scope: 'user' | 'system',
    userId: string | null,
    patch: UpdateSettingsDto,
    actorId: string,
  ): Promise<SettingsDocument> {
    const entries = flattenPatch(patch);
    for (const entry of entries) {
      if (!isValidSettingValue(entry.key, entry.value)) {
        throw new BadRequestException(`Invalid value for setting ${entry.key}`);
      }
    }
    if (entries.length === 0) return this.read(scope, userId);

    const before = await this.read(scope, userId);
    await this.prisma.$transaction(async (tx) => {
      for (const entry of entries) {
        const existing = await tx.setting.findFirst({
          where: { scope, userId: scope === 'user' ? userId : null, key: entry.key },
          select: { id: true },
        });
        const value = entry.value as Prisma.InputJsonValue;
        if (existing) {
          await tx.setting.update({ where: { id: existing.id }, data: { value } });
        } else {
          await tx.setting.create({
            data: {
              scope,
              userId: scope === 'user' ? userId : null,
              key: entry.key,
              value,
            },
          });
        }
      }
    });

    const after = await this.read(scope, userId);
    const changedKeys = entries
      .filter((entry) => valueFor(before, entry.key) !== valueFor(after, entry.key))
      .map((entry) => entry.key);
    if (changedKeys.length === 0) return after;
    await this.events.publishAsync(
      createDomainEvent(
        DOMAIN_EVENTS.AUDIT_RECORDED,
        {
          actorId,
          projectId: null,
          taskId: null,
          module: 'settings',
          action: scope === 'user' ? 'settings.user.updated' : 'settings.system.updated',
          entityId: scope === 'user' ? (userId ?? SYSTEM_ENTITY_ID) : SYSTEM_ENTITY_ID,
          oldData: { scope, keys: changedKeys },
          newData: { scope, keys: changedKeys },
        },
        this.correlation.getId(),
      ),
    );
    return after;
  }
}
