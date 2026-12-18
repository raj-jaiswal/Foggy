/** Rolling synthetic IST forecast, never a provider capture. */
export function fogDemo(now: number) {
  const local = new Date(now + 330 * 60000);
  const currentHour = local.setUTCMinutes(0, 0, 0);
  const time = Array.from({ length: 48 }, (_, i) =>
    new Date(currentHour + (i - 4) * 3600000).toISOString().slice(0, 16));
  const days = [time[0].slice(0, 10), time[24].slice(0, 10)];
  // Index 1 is three hours before the current sample at index 4.
  const dip = [2200, 900, 580, 340, 510, 830, 1450, 3200];
  const visibility = time.map((_, i) => dip[i - 1] ?? 6000);
  return {
    fetchedAt: new Date(now).toISOString(),
    forecast: {
      latitude: 25.7, longitude: 85.2, generationtime_ms: 0, elevation: 50,
      timezone: 'Asia/Kolkata', timezone_abbreviation: 'IST', utc_offset_seconds: 19800,
      hourly_units: { time: 'iso8601', visibility: 'm', wind_speed_10m: 'km/h' },
      hourly: { time, visibility, wind_speed_10m: visibility.map(m => m < 1000 ? 1 : 6) },
      daily_units: { time: 'iso8601', sunrise: 'iso8601', sunset: 'iso8601' },
      daily: {
        time: days, sunrise: days.map(d => d + 'T06:30'), sunset: days.map(d => d + 'T17:00'),
      },
    },
  };
}
