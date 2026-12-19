import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsBoolean, IsIn, IsObject, IsOptional, ValidateNested } from 'class-validator';

export const SETTINGS_THEMES = ['system', 'light', 'dark'] as const;
export const SETTINGS_TASK_VIEWS = ['list', 'board'] as const;
export const SETTINGS_PAGE_SIZES = [20, 50, 100] as const;

export type SettingsTheme = (typeof SETTINGS_THEMES)[number];
export type SettingsTaskView = (typeof SETTINGS_TASK_VIEWS)[number];
export type SettingsPageSize = (typeof SETTINGS_PAGE_SIZES)[number];

export const SETTING_KEYS = {
  EMAIL_ENABLED: 'notifications.emailEnabled',
  IN_APP_ENABLED: 'notifications.inAppEnabled',
  DUE_SOON_REMINDERS: 'notifications.dueSoonReminders',
  THEME: 'theme',
  TASK_VIEW: 'defaults.taskView',
  PAGE_SIZE: 'defaults.pageSize',
} as const;

export type SettingKey = (typeof SETTING_KEYS)[keyof typeof SETTING_KEYS];

export interface SettingsDocument {
  notifications: {
    emailEnabled: boolean;
    inAppEnabled: boolean;
    dueSoonReminders: boolean;
  };
  theme: SettingsTheme;
  defaults: {
    taskView: SettingsTaskView;
    pageSize: SettingsPageSize;
  };
}

export interface SettingPatchEntry {
  key: SettingKey;
  value: boolean | SettingsTheme | SettingsTaskView | SettingsPageSize;
}

export class NotificationSettingsDto {
  @ApiProperty() @IsBoolean() emailEnabled!: boolean;
  @ApiProperty() @IsBoolean() inAppEnabled!: boolean;
  @ApiProperty() @IsBoolean() dueSoonReminders!: boolean;
}

export class DefaultSettingsDto {
  @ApiProperty({ enum: SETTINGS_TASK_VIEWS })
  @IsIn(SETTINGS_TASK_VIEWS)
  taskView!: SettingsTaskView;
  @ApiProperty({ enum: SETTINGS_PAGE_SIZES })
  @IsIn(SETTINGS_PAGE_SIZES)
  pageSize!: SettingsPageSize;
}

export class SettingsPayloadDto {
  @ApiProperty({ type: NotificationSettingsDto }) notifications!: NotificationSettingsDto;
  @ApiProperty({ enum: SETTINGS_THEMES }) theme!: SettingsTheme;
  @ApiProperty({ type: DefaultSettingsDto }) defaults!: DefaultSettingsDto;
}

export class SettingsResponseDto {
  @ApiProperty({ enum: ['user', 'system'] }) scope!: 'user' | 'system';
  @ApiProperty({ type: SettingsPayloadDto }) settings!: SettingsPayloadDto;
}

export class NotificationSettingsPatchDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  emailEnabled?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  inAppEnabled?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  dueSoonReminders?: boolean;
}

export class DefaultSettingsPatchDto {
  @ApiPropertyOptional({ enum: SETTINGS_TASK_VIEWS })
  @IsOptional()
  @IsIn(SETTINGS_TASK_VIEWS)
  taskView?: SettingsTaskView;

  @ApiPropertyOptional({ enum: SETTINGS_PAGE_SIZES })
  @IsOptional()
  @IsIn(SETTINGS_PAGE_SIZES)
  pageSize?: SettingsPageSize;
}

export class UpdateSettingsDto {
  @ApiPropertyOptional({ type: NotificationSettingsPatchDto })
  @IsOptional()
  @IsObject()
  @ValidateNested()
  @Type(() => NotificationSettingsPatchDto)
  notifications?: NotificationSettingsPatchDto;

  @ApiPropertyOptional({ enum: SETTINGS_THEMES })
  @IsOptional()
  @IsIn(SETTINGS_THEMES)
  theme?: SettingsTheme;

  @ApiPropertyOptional({ type: DefaultSettingsPatchDto })
  @IsOptional()
  @IsObject()
  @ValidateNested()
  @Type(() => DefaultSettingsPatchDto)
  defaults?: DefaultSettingsPatchDto;
}
