import type { ApiResult, StorageMode } from './index.ts';

export interface DeviceSettings {
  alertThresholdMeters: number;
  quietHoursStart: string;
  quietHoursEnd: string;
  defaultPrepMinutes: number;
}

export type SettingsResponse = ApiResult<{
  storageMode: StorageMode;
  settings: DeviceSettings;
  watchCount: number;
}>;

export type ClearWatchesResponse = ApiResult<{ storageMode: StorageMode; removed: number }>;
