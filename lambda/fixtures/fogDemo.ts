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
  const clearHours = [
    5680, 6290, 6810, 7240, 7620, 8040, 8470, 8780, 8890, 8760, 8510, 8130,
    7680, 7170, 6590, 6030, 5520, 5140, 4820, 4510, 4250, 4110, 4160, 4380,
    4720, 5190, 5760, 6370, 6930, 7410, 7750, 7960, 8040, 7980, 7800,
  ];
  const visibility = [...event, ...clearHours];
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
