import type { AirWindowPreview, ApiResult } from '../../packages/types/index.ts';
import { fetchAirForecast, parseAirForecast } from '../adapters/openMeteoAir.ts';
import { rankAirWindows } from '../core/airWindow.ts';
import fixture from '../fixtures/patna-air.json' with { type: 'json' };

/** Preview fully covered model windows with a fixed replay clock in fixture mode. */
export async function airWindowResponse(place: AirWindowPreview['place'], rawDuration = '90',
  dataMode: 'fixtures' | 'live'): Promise<ApiResult<AirWindowPreview>> {
  const durationMinutes = Number(rawDuration);
  if (!/^\d+$/.test(rawDuration) || durationMinutes < 1 || durationMinutes > 720) {
    return {ok: false, error: {
      code: 'BAD_INPUT', message: 'Use 1 to 720 whole minutes.', retryable: false,
    }};
  }
  const replay = dataMode === 'fixtures';
  const forecast = replay
    ? (place.lat === 25.5941 && place.lng === 85.1376 ? {
        fetchedAt: fixture.fetchedAt,
        hours: parseAirForecast(fixture.forecast, fixture.fetchedAt),
      } : null)
    : await fetchAirForecast(place.lat, place.lng);
  const now = replay ? Date.parse(fixture.fetchedAt) : Date.now();
  const windows = rankAirWindows(forecast?.hours ?? [], durationMinutes, now);
  return {
    ok: true, dataMode, place, locale: 'en-IN', timezone: 'Asia/Kolkata',
    source: replay ? 'synthetic fixture' : 'open-meteo-air',
    asOf: new Date(now).toISOString(), fetchedAt: forecast?.fetchedAt ?? null,
    durationMinutes, unit: '\u00b5g/m\u00b3',
    method: 'Model forecast held constant for each hour and weighted by overlap time. Starts now and every half-hour for 12 hours. Windows may overlap.',
    message: windows.length ? 'lower forecast PM2.5 among the available windows' : 'not enough forecast data',
    windows,
  };
}
