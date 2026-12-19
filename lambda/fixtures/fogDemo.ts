import { FOG_DEMO } from '../../packages/types/places.ts';

/** Rolling synthetic IST forecast, never a provider capture. */
export function fogDemo(now: number) {
  const local = new Date(now + 330 * 60000);
  const currentHour = local.setUTCMinutes(0, 0, 0);
  const time = Array.from({ length: 48 }, (_, i) =>
    new Date(currentHour + i * 3600000).toISOString().slice(0, 16));
  const days = [...new Set(time.map(t => t.slice(0, 10)))];
  // Dense now, thickening for two hours before a plateau and gradual dispersal.
  const event = [190, 140, 100, 100, 100, 150, 280, 490, 820, 1250, 2100, 3600, 5000];
  const visibility = time.map((_, i) => event[i] ?? 6000);
  const wind = visibility.map(m => m < 200 ? 1 : m < 500 ? 1.5 : m < 1000 ? 2 : m < 3000 ? 4 : 6);
  return {
    fetchedAt: new Date(now).toISOString(),
    forecast: {
      latitude: FOG_DEMO.lat, longitude: FOG_DEMO.lng, generationtime_ms: 0, elevation: 50,
      timezone: 'Asia/Kolkata', timezone_abbreviation: 'IST', utc_offset_seconds: 19800,
      hourly_units: { time: 'iso8601', visibility: 'm', wind_speed_10m: 'km/h' },
      hourly: { time, visibility, wind_speed_10m: wind },
      daily_units: { time: 'iso8601', sunrise: 'iso8601', sunset: 'iso8601' },
      daily: {
        time: days, sunrise: days.map(d => d + 'T06:30'), sunset: days.map(d => d + 'T17:00'),
      },
    },
  };
}
