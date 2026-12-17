import type { FogBand } from '../../packages/types/index.ts';

const bands: readonly [number, FogBand, number][] = [
  [5000, 'clear', 1],
  [1000, 'mist', 1.1],
  [500, 'fog', 1.3],
  [200, 'moderate', 1.5],
  [50, 'dense', 1.75],
  [0, 'very_dense', 2],
];

/** Look up a visibility band and assumed delay factor, abstaining on invalid metres. */
export function fogEffect(meters: unknown) {
  if (typeof meters === 'number' && Number.isFinite(meters)) {
    for (const [minimum, band, multiplier] of bands) {
      if (meters >= minimum) return { band, multiplier };
    }
  }
  return { band: 'unknown', multiplier: null } as const;
}

/** Return the shared band label for a visibility sample. */
export function fogBand(meters: unknown) {
  return fogEffect(meters).band;
}
