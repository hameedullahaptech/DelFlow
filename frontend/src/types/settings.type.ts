export type SettingsScope = 'user' | 'system';
export type ThemeSetting = 'system' | 'light' | 'dark';
export type TaskViewSetting = 'list' | 'board';
export type PageSizeSetting = 20 | 50 | 100;

export interface SettingsPayload {
  notifications: {
    emailEnabled: boolean;
    inAppEnabled: boolean;
    dueSoonReminders: boolean;
  };
  theme: ThemeSetting;
  defaults: {
    taskView: TaskViewSetting;
    pageSize: PageSizeSetting;
  };
}

export interface SettingsResponse {
  scope: SettingsScope;
  settings: SettingsPayload;
}

export interface UpdateSettingsInput {
  notifications?: Partial<SettingsPayload['notifications']>;
  theme?: ThemeSetting;
  defaults?: Partial<SettingsPayload['defaults']>;
}
