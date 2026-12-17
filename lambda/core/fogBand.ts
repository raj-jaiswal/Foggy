import type { FogBand } from './types.js';

export interface FogBandSpec {
  band: FogBand;
  label: string;
  multiplier: number;
  copy: string;
}

const FOG_SPECS: Record<FogBand, FogBandSpec> = {
  clear: {
    band: 'clear',
    label: 'Clear',
    multiplier: 1.0,
    copy: 'No fog on your route.',
  },
  mist: {
    band: 'mist',
    label: 'Mist',
    multiplier: 1.1,
    copy: 'Hazy. Add a few minutes.',
  },
  fog: {
    band: 'fog',
    label: 'Fog',
    multiplier: 1.3,
    copy: 'Fog. Headlights the whole way.',
  },
  moderate: {
    band: 'moderate',
    label: 'Moderate fog',
    multiplier: 1.5,
    copy: 'Moderate fog. Leave earlier than you think.',
  },
  dense: {
    band: 'dense',
    label: 'Dense fog',
    multiplier: 1.75,
    copy: 'Dense fog. Do not plan on the usual time.',
  },
  very_dense: {
    band: 'very_dense',
    label: 'Very dense fog',
    multiplier: 2.0,
    copy: 'Very dense fog. If you can move it, move it.',
  },
};

/** Converts visibility in metres to the IMD fog band. */
export function visibilityToFogBand(meters: number): FogBand {
  if (meters >= 5000) return 'clear';
  if (meters >= 1000) return 'mist';
  if (meters >= 500) return 'fog';
  if (meters >= 200) return 'moderate';
  if (meters >= 50) return 'dense';
  return 'very_dense';
}

/** Returns the travel-time multiplier for a fog band. */
export function fogMultiplier(band: FogBand): number {
  return FOG_SPECS[band].multiplier;
}

/** Returns the product-voice copy for a fog band. */
export function fogBandCopy(band: FogBand): string {
  return FOG_SPECS[band].copy;
}

/** Returns the human-readable band name. */
export function fogBandLabel(band: FogBand): string {
  return FOG_SPECS[band].label;
}

/** Formats an epoch ms or Date in Asia/Kolkata ISO-8601 with +05:30 offset. */
export function toIstIso(date: Date | number): string {
  const ms = typeof date === 'number' ? date : date.getTime();
  const istMs = ms + 330 * 60_000;
  const d = new Date(istMs);
  const yyyy = d.getUTCFullYear();
  const mm = String(d.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(d.getUTCDate()).padStart(2, '0');
  const hh = String(d.getUTCHours()).padStart(2, '0');
  const min = String(d.getUTCMinutes()).padStart(2, '0');
  const ss = String(d.getUTCSeconds()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}T${hh}:${min}:${ss}+05:30`;
}

/** Extracts HH:mm in Asia/Kolkata from an ISO timestamp, Date, or epoch ms. */
export function toIstHHmm(isoOrDate: string | Date | number): string {
  const ms =
    typeof isoOrDate === 'number'
      ? isoOrDate
      : typeof isoOrDate === 'string'
        ? new Date(isoOrDate).getTime()
        : isoOrDate.getTime();
  const istMs = ms + 330 * 60_000;
  const d = new Date(istMs);
  const hh = String(d.getUTCHours()).padStart(2, '0');
  const min = String(d.getUTCMinutes()).padStart(2, '0');
  return `${hh}:${min}`;
}
