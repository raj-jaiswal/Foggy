import type { DeviceSettings } from '../../packages/types/index.ts';

export const defaults: DeviceSettings = {
  alertThresholdMeters: 1000, quietHoursStart: '22:00', quietHoursEnd: '06:00', defaultPrepMinutes: 45,
};

export function inQuietHours(settings:DeviceSettings, now:number) {
  const local = new Date(now + 330 * 60000).toISOString().slice(11,16);
  const {quietHoursStart:start,quietHoursEnd:end}=settings;
  return start <= end ? local >= start && local < end : local >= start || local < end;
}

function validTime(value: unknown) {
  return typeof value === 'string' && /^([01][0-9]|2[0-3]):[0-5][0-9]$/.test(value);
}

export function parseSettings(raw: string): DeviceSettings | string {
  let value: DeviceSettings;
  try {
    value = JSON.parse(raw);
  } catch {
    return 'Expected a JSON settings object.';
  }
  if (!Number.isInteger(value?.alertThresholdMeters) ||
      value.alertThresholdMeters < 100 || value.alertThresholdMeters > 5000) {
    return 'Alert threshold must be a whole number from 100 to 5000 metres.';
  }
  if (!validTime(value.quietHoursStart)) return 'Quiet hours start must be a valid HH:MM time in IST.';
  if (!validTime(value.quietHoursEnd)) return 'Quiet hours end must be a valid HH:MM time in IST.';
  if (!Number.isInteger(value.defaultPrepMinutes) ||
      value.defaultPrepMinutes < 0 || value.defaultPrepMinutes > 180) {
    return 'Default prep minutes must be a whole number from 0 to 180.';
  }
  if (Object.keys(value).length !== 4) return 'Unexpected settings field.';
  return value;
}
