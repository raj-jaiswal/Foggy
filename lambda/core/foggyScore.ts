import type { FogBand, ScoreBand } from '../../packages/types/index.ts';
import { fogBand } from './fogBand.ts';

const penalties: Record<FogBand, number> = {
  clear: 0, mist: 12, fog: 28, moderate: 45, dense: 62, very_dense: 80,
};

/** Classify a rounded Foggy score using inclusive lower bounds. */
export function scoreBand(score: number): ScoreBand {
  if (score >= 85) return 'Clear run';
  if (score >= 65) return 'Hazy';
  if (score >= 40) return 'Fogged';
  if (score >= 15) return 'Heavy';
  return 'Shut in';
}

function airPenalty(aqi: number | null) {
  if (aqi === null || aqi <= 50) return 0;
  if (aqi <= 100) return 5;
  if (aqi <= 200) return 10;
  if (aqi <= 300) return 18;
  return aqi <= 400 ? 26 : 34;
}

/** Score forecast visibility, nullable Indian AQI and wind in km/h for display only. */
export function foggyScore(meters: number | null, aqi: number | null, windKph: number | null) {
  const visibility = fogBand(meters);
  if (visibility === 'unknown') return { score: null, band: null };
  const calm = windKph !== null && windKph < 2 ? 8 : 0;
  const raw = 100 - penalties[visibility] - airPenalty(aqi) - calm;
  const score = Math.max(0, Math.min(100, Math.round(raw)));
  return { score, band: scoreBand(score) };
}
