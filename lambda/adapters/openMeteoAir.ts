import type { AirForecastHour } from '../../packages/types/index.ts';
import { recordSourceFailure, recordSourceSuccess } from './sourceTelemetry.ts';

function object(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' ? value as Record<string, unknown> : {};
}

/** Decode only hourly IST model PM2.5 concentrations, leaving invalid hours absent. */
export function parseAirForecast(input: unknown, fetchedAt: string): AirForecastHour[] {
  const raw = object(input);
  const { time, pm2_5 } = object(raw.hourly);
  const unit = object(raw.hourly_units).pm2_5;
  if (raw.timezone !== 'Asia/Kolkata' || raw.utc_offset_seconds !== 19800 ||
      (unit !== '\u03bcg/m\u00b3' && unit !== '\u00b5g/m\u00b3') ||
      !Array.isArray(time) || !Array.isArray(pm2_5) || time.length !== pm2_5.length) return [];

  const hours: AirForecastHour[] = [];
  for (const [i, stamp] of time.entries()) {
    if (typeof stamp !== 'string' || !/^\d{4}-\d\d-\d\dT\d\d:00$/.test(stamp)) continue;
    const validAt = `${stamp}:00+05:30`;
    const ms = Date.parse(validAt);
    if (!Number.isFinite(ms) || new Date(ms + 19800000).toISOString().slice(0,16) !== stamp) continue;
    const pm25 = pm2_5[i];
    if (Number.isFinite(pm25) && pm25 >= 0) hours.push({validAt, pm25, fetchedAt});
  }
  return hours;
}

let cache: {key: string; fetchedAt: string; hours: AirForecastHour[]} | undefined;

/** Request two calendar days from Open-Meteo Air Quality or return null on provider failure. */
export async function fetchAirForecast(lat: number, lng: number) {
  const key = `${lat},${lng}`;
  if (cache?.key === key && Date.now() - Date.parse(cache.fetchedAt) < 900000) return cache;
  const params = new URLSearchParams({
    latitude: String(lat), longitude: String(lng), hourly: 'pm2_5',
    timezone: 'Asia/Kolkata', forecast_days: '2',
  });
  const started = Date.now();
  try {
    const response = await fetch(`https://air-quality-api.open-meteo.com/v1/air-quality?${params}`, {
      signal: AbortSignal.timeout(8000), redirect: 'error',
    });
    if (!response.ok) {
      recordSourceFailure('open-meteo-air', `http_${response.status}`, Date.now() - started);
      return null;
    }
    const raw: unknown = await response.json();
    const fetchedAt = new Date().toISOString();
    const hours = parseAirForecast(raw, fetchedAt);
    if (hours.length) {
      recordSourceSuccess('open-meteo-air', Date.now() - started);
      cache = {key, fetchedAt, hours};
    } else {
      recordSourceFailure('open-meteo-air', 'no_records', Date.now() - started);
    }
    return {fetchedAt, hours};
  } catch {
    recordSourceFailure('open-meteo-air', 'fetch_error', Date.now() - started);
    return null;
  }
}
