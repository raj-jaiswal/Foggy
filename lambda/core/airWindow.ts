import { toIstHHmm, toIstIso } from './fogBand.js';
import { clamp } from './foggyScore.js';
import type { AirSlot, AirStation, AirWindow } from './types.js';

export interface HourlyAirWeatherPoint {
  t: string; // ISO
  usAqi: number | null;
  visibilityMeters: number | null;
  windKph: number | null;
}

export interface ComputeAirWindowInput {
  place: { lat: number; lng: number; label: string };
  durationMinutes: number;
  activity: 'fielding' | 'batting' | 'running';
  stations: AirStation[];
  hourlySeries: HourlyAirWeatherPoint[];
  now: Date;
}

const ACTIVITY_THRESHOLD: Record<'fielding' | 'batting' | 'running', number> = {
  running: 100,
  fielding: 150,
  batting: 200,
};

/** Computes ranked 90-minute outdoor air windows over the next 12 hours. */
export function computeAirWindow(input: ComputeAirWindowInput): AirWindow {
  const { place, durationMinutes, activity, stations, hourlySeries, now } = input;

  const normalizedStations = stations.map((s) => ({
    ...s,
    includedInRanking:
      s.aqi.value !== null && s.ageMinutes !== null && s.ageMinutes <= 180,
  }));

  const nearby8km = normalizedStations.filter((s) => s.distanceKm <= 8);
  const freshNearby = nearby8km.filter((s) => s.includedInRanking);
  const freshAny = normalizedStations.filter((s) => s.includedInRanking);
  const referencePool = freshNearby.length > 0 ? freshNearby : freshAny;

  const baselineStation =
    referencePool.length > 0
      ? [...referencePool].sort((a, b) => (a.aqi.value ?? 999) - (b.aqi.value ?? 999))[0]
      : null;

  const baselineAqi = baselineStation?.aqi.value ?? null;
  const baselineScale = baselineStation?.aqiScale ?? 'US';

  // Anchor slots to the next whole or half hour in IST
  const nowMs = now.getTime();
  const halfHourMs = 30 * 60_000;
  const firstSlotStartMs = Math.ceil(nowMs / halfHourMs) * halfHourMs;
  const slotMs = Math.max(30, durationMinutes) * 60_000;

  const slots: AirSlot[] = [];
  const threshold = ACTIVITY_THRESHOLD[activity];

  // Generate up to 8 slots covering the next 12 hours
  for (let i = 0; i < 8; i++) {
    const startMs = firstSlotStartMs + i * 90 * 60_000;
    const endMs = startMs + slotMs;
    if (startMs - nowMs > 12 * 3_600_000) break;

    const matchingHours = hourlySeries.filter((pt) => {
      const tMs = new Date(pt.t).getTime();
      return tMs >= startMs - 30 * 60_000 && tMs <= endMs + 30 * 60_000;
    });

    const avgVis =
      matchingHours.length > 0
        ? Math.round(
            matchingHours.reduce((acc, p) => acc + (p.visibilityMeters ?? 1500), 0) /
              matchingHours.length
          )
        : 1500;
    const avgWind =
      matchingHours.length > 0
        ? Number(
            (
              matchingHours.reduce((acc, p) => acc + (p.windKph ?? 3), 0) /
              matchingHours.length
            ).toFixed(1)
          )
        : 3.0;
    const modelUsAqi =
      matchingHours.length > 0
        ? Math.round(
            matchingHours.reduce((acc, p) => acc + (p.usAqi ?? 180), 0) /
              matchingHours.length
          )
        : 180;

    // For slots within the first 3 hours, anchor on fresh station reading adjusted by hourly dispersion trend
    const hoursOut = (startMs - nowMs) / 3_600_000;
    let slotAqi = modelUsAqi;
    let aqiScale: 'CPCB' | 'US' = 'US';

    if (baselineAqi !== null && hoursOut <= 3.5) {
      const firstModel = hourlySeries[0]?.usAqi ?? modelUsAqi;
      const ratio = firstModel > 0 ? modelUsAqi / firstModel : 1;
      slotAqi = Math.round(baselineAqi * clamp(ratio, 0.75, 1.25));
      aqiScale = baselineScale;
    } else if (baselineAqi !== null) {
      slotAqi = Math.round(0.4 * baselineAqi + 0.6 * modelUsAqi);
      aqiScale = baselineScale;
    }

    const normalisedAqi = clamp((slotAqi / 500) * 100, 0, 100);
    const score = Number(
      (
        0.6 * normalisedAqi +
        0.3 * (1000 / Math.max(avgVis, 100)) * 10 +
        0.1 * (1 / Math.max(avgWind, 1)) * 10
      ).toFixed(2)
    );

    const startStr = toIstHHmm(startMs);
    const endStr = toIstHHmm(endMs);
    const stationText = baselineStation ? ` at ${baselineStation.name.split(',')[0]}` : '';
    const windNote = avgWind >= 6 ? 'wind picking up' : avgWind >= 3 ? 'light breeze' : 'calm air';
    const freshText =
      freshNearby.length > 0
        ? `${freshNearby.length} ${freshNearby.length === 1 ? 'station' : 'stations'} fresh`
        : 'modelled forecast';
    const activityNote =
      slotAqi <= threshold
        ? `within ${activity} limit (${threshold})`
        : `above ${activity} limit (${threshold}), pick shortest exposure`;

    const reason = `${startStr} to ${endStr}. ${aqiScale === 'US' ? 'US AQI' : 'AQI'} ${slotAqi}${stationText}, ${windNote}, ${freshText}, ${activityNote}.`;

    slots.push({
      start: toIstIso(startMs),
      end: toIstIso(endMs),
      score,
      aqi: slotAqi,
      aqiScale,
      windKph: avgWind,
      visibilityMeters: avgVis,
      reason,
    });
  }

  slots.sort((a, b) => a.score - b.score);
  const topSlots = slots.slice(0, 3);
  const forecastAfterTime = toIstHHmm(nowMs + 3 * 3_600_000);
  const caveat = `Based on ${nearby8km.length} ${nearby8km.length === 1 ? 'station' : 'stations'} within 8 km, ${freshNearby.length} fresh. Model forecast after ${forecastAfterTime}.`;

  return {
    place,
    durationMinutes,
    activity,
    best: topSlots[0] ?? null,
    slots: topSlots,
    caveat,
    stations: normalizedStations,
    computedAt: toIstIso(now),
  };
}
