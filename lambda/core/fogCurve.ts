import type { FogBand, FogCurve, VisibilityPoint } from '../../packages/types/index.ts';

const hour = 3600000;

/** Classify visibility in metres using Foggy's inclusive lower bounds. */
export function fogBand(meters: number): FogBand {
  if (meters >= 5000) return 'clear';
  if (meters >= 1000) return 'mist';
  if (meters >= 500) return 'fog';
  if (meters >= 200) return 'moderate';
  return meters >= 50 ? 'dense' : 'very_dense';
}

/** Group consecutive fog hours. End is the last supported hour, never a clearance estimate. */
export function summarize(points: VisibilityPoint[], at: number) {
  const fogWindows: FogCurve['fogWindows'] = [];
  let current: VisibilityPoint | undefined;
  let clearsAt: string | null = null;
  let tracking = false;
  let previous = 0;

  for (const point of points) {
    const time = Date.parse(point.t);
    const consecutive = time - previous === hour;
    previous = time;
    if (!consecutive) tracking = false;
    if (time <= at && at < time + hour) {
      current = point;
      tracking = point.meters < 1000;
    }
    if (point.meters >= 1000) {
      if (tracking) clearsAt = point.t;
      tracking = false;
      continue;
    }
    const last = fogWindows.at(-1);
    if (!last || time - Date.parse(last.end) !== hour) {
      fogWindows.push({ start: point.t, end: point.t, worstMeters: point.meters, worstAt: point.t });
    } else {
      last.end = point.t;
      if (point.meters < last.worstMeters) {
        last.worstMeters = point.meters;
        last.worstAt = point.t;
      }
    }
  }
  return { current, fogWindows, clearsAt };
}
