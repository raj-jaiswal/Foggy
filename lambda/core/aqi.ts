export type CanonicalPollutant = 'PM2.5' | 'PM10' | 'NO2' | 'SO2' | 'CO' | 'O3' | 'NH3' | 'Pb';

interface Breakpoint {
  bpLo: number;
  bpHi: number;
  iLo: number;
  iHi: number;
}

const POLLUTANT_UNIT: Record<CanonicalPollutant, string> = {
  'PM2.5': 'µg/m³',
  PM10: 'µg/m³',
  NO2: 'µg/m³',
  SO2: 'µg/m³',
  CO: 'mg/m³',
  O3: 'µg/m³',
  NH3: 'µg/m³',
  Pb: 'µg/m³',
};

// CPCB breakpoints from Section 9.5 / Appendix B.
// Continuous transitions across adjacent integer breakpoints avoid null gaps on decimals.
const BREAKPOINTS: Record<CanonicalPollutant, Breakpoint[]> = {
  'PM2.5': [
    { bpLo: 0, bpHi: 30, iLo: 0, iHi: 50 },
    { bpLo: 31, bpHi: 60, iLo: 51, iHi: 100 },
    { bpLo: 61, bpHi: 90, iLo: 101, iHi: 200 },
    { bpLo: 91, bpHi: 120, iLo: 201, iHi: 300 },
    { bpLo: 121, bpHi: 250, iLo: 301, iHi: 400 },
    { bpLo: 250, bpHi: 500, iLo: 401, iHi: 500 },
  ],
  PM10: [
    { bpLo: 0, bpHi: 50, iLo: 0, iHi: 50 },
    { bpLo: 51, bpHi: 100, iLo: 51, iHi: 100 },
    { bpLo: 101, bpHi: 250, iLo: 101, iHi: 200 },
    { bpLo: 251, bpHi: 350, iLo: 201, iHi: 300 },
    { bpLo: 351, bpHi: 430, iLo: 301, iHi: 400 },
    { bpLo: 430, bpHi: 600, iLo: 401, iHi: 500 },
  ],
  NO2: [
    { bpLo: 0, bpHi: 40, iLo: 0, iHi: 50 },
    { bpLo: 41, bpHi: 80, iLo: 51, iHi: 100 },
    { bpLo: 81, bpHi: 180, iLo: 101, iHi: 200 },
    { bpLo: 181, bpHi: 280, iLo: 201, iHi: 300 },
    { bpLo: 281, bpHi: 400, iLo: 301, iHi: 400 },
    { bpLo: 400, bpHi: 800, iLo: 401, iHi: 500 },
  ],
  SO2: [
    { bpLo: 0, bpHi: 40, iLo: 0, iHi: 50 },
    { bpLo: 41, bpHi: 80, iLo: 51, iHi: 100 },
    { bpLo: 81, bpHi: 380, iLo: 101, iHi: 200 },
    { bpLo: 381, bpHi: 800, iLo: 201, iHi: 300 },
    { bpLo: 801, bpHi: 1600, iLo: 301, iHi: 400 },
    { bpLo: 1600, bpHi: 2620, iLo: 401, iHi: 500 },
  ],
  CO: [
    { bpLo: 0, bpHi: 1, iLo: 0, iHi: 50 },
    { bpLo: 1.1, bpHi: 2, iLo: 51, iHi: 100 },
    { bpLo: 2.1, bpHi: 10, iLo: 101, iHi: 200 },
    { bpLo: 10.1, bpHi: 17, iLo: 201, iHi: 300 },
    { bpLo: 17.1, bpHi: 34, iLo: 301, iHi: 400 },
    { bpLo: 34, bpHi: 60, iLo: 401, iHi: 500 },
  ],
  O3: [
    { bpLo: 0, bpHi: 50, iLo: 0, iHi: 50 },
    { bpLo: 51, bpHi: 100, iLo: 51, iHi: 100 },
    { bpLo: 101, bpHi: 168, iLo: 101, iHi: 200 },
    { bpLo: 169, bpHi: 208, iLo: 201, iHi: 300 },
    { bpLo: 209, bpHi: 748, iLo: 301, iHi: 400 },
    { bpLo: 748, bpHi: 1000, iLo: 401, iHi: 500 },
  ],
  NH3: [
    { bpLo: 0, bpHi: 200, iLo: 0, iHi: 50 },
    { bpLo: 201, bpHi: 400, iLo: 51, iHi: 100 },
    { bpLo: 401, bpHi: 800, iLo: 101, iHi: 200 },
    { bpLo: 801, bpHi: 1200, iLo: 201, iHi: 300 },
    { bpLo: 1201, bpHi: 1800, iLo: 301, iHi: 400 },
    { bpLo: 1800, bpHi: 2500, iLo: 401, iHi: 500 },
  ],
  Pb: [
    { bpLo: 0, bpHi: 0.5, iLo: 0, iHi: 50 },
    { bpLo: 0.51, bpHi: 1, iLo: 51, iHi: 100 },
    { bpLo: 1.1, bpHi: 2, iLo: 101, iHi: 200 },
    { bpLo: 2.1, bpHi: 3, iLo: 201, iHi: 300 },
    { bpLo: 3.1, bpHi: 3.5, iLo: 301, iHi: 400 },
    { bpLo: 3.5, bpHi: 5, iLo: 401, iHi: 500 },
  ],
};

export function normalizePollutantId(raw: string): CanonicalPollutant | null {
  const key = raw.trim().toUpperCase();
  if (key === 'PM2.5' || key === 'PM25' || key === 'PM2_5') return 'PM2.5';
  if (key === 'PM10') return 'PM10';
  if (key === 'NO2') return 'NO2';
  if (key === 'SO2') return 'SO2';
  if (key === 'CO') return 'CO';
  if (key === 'OZONE' || key === 'O3') return 'O3';
  if (key === 'NH3') return 'NH3';
  if (key === 'PB') return 'Pb';
  return null;
}

export function pollutantUnit(id: CanonicalPollutant): string {
  return POLLUTANT_UNIT[id];
}

/** Computes the CPCB sub-index (0-500) for a single pollutant average. */
export function computeSubIndex(pollutant: CanonicalPollutant, concentration: number): number | null {
  if (!Number.isFinite(concentration) || concentration < 0) return null;
  const bands = BREAKPOINTS[pollutant];

  for (let i = 0; i < bands.length; i++) {
    const b = bands[i];
    if (concentration >= b.bpLo && concentration <= b.bpHi) {
      if (b.bpHi === b.bpLo) return b.iLo;
      const raw = ((b.iHi - b.iLo) / (b.bpHi - b.bpLo)) * (concentration - b.bpLo) + b.iLo;
      return Math.min(500, Math.max(0, Math.round(raw)));
    }
    // Bridge fractional gap between bands (e.g. 30.4 between 30 and 31)
    if (i < bands.length - 1) {
      const next = bands[i + 1];
      if (concentration > b.bpHi && concentration < next.bpLo) {
        const raw =
          ((next.iLo - b.iHi) / (next.bpLo - b.bpHi)) * (concentration - b.bpHi) + b.iHi;
        return Math.min(500, Math.max(0, Math.round(raw)));
      }
    }
  }

  // Above top breakpoint
  const top = bands[bands.length - 1];
  const raw = ((top.iHi - top.iLo) / (top.bpHi - top.bpLo)) * (concentration - top.bpLo) + top.iLo;
  return Math.min(500, Math.max(401, Math.round(raw)));
}

export function aqiBandLabel(aqi: number): string {
  if (aqi <= 50) return 'Good';
  if (aqi <= 100) return 'Satisfactory';
  if (aqi <= 200) return 'Moderate';
  if (aqi <= 300) return 'Poor';
  if (aqi <= 400) return 'Very poor';
  return 'Severe';
}

export interface PollutantReadingInput {
  id: string;
  avg: number;
  unit?: string;
}

export interface IndianAqiResult {
  aqi: number | null;
  band: string;
  dominantPollutant: CanonicalPollutant | null;
  pollutants: { id: string; avg: number; unit: string; subIndex: number | null }[];
  note?: string;
}

/**
 * Computes composite Indian AQI from CPCB pollutant averages.
 * Valid only when >= 3 pollutants are present AND at least one is PM2.5 or PM10.
 */
export function computeIndianAqi(inputs: PollutantReadingInput[]): IndianAqiResult {
  const byCanonical = new Map<CanonicalPollutant, number>();

  for (const item of inputs) {
    const canonical = normalizePollutantId(item.id);
    if (!canonical || !Number.isFinite(item.avg) || item.avg < 0) continue;
    // CPCB CO is reported in mg/m3; OpenAQ sometimes reports ug/m3 if mislabelled, handled in adapter
    byCanonical.set(canonical, item.avg);
  }

  const pollutants: { id: string; avg: number; unit: string; subIndex: number | null }[] = [];
  let maxSub = -1;
  let dominant: CanonicalPollutant | null = null;

  for (const [id, avg] of byCanonical.entries()) {
    const subIndex = computeSubIndex(id, avg);
    pollutants.push({ id, avg, unit: POLLUTANT_UNIT[id], subIndex });
    if (subIndex !== null && subIndex > maxSub) {
      maxSub = subIndex;
      dominant = id;
    }
  }

  const hasParticulate = byCanonical.has('PM2.5') || byCanonical.has('PM10');
  if (pollutants.length < 3 || !hasParticulate || maxSub < 0) {
    return {
      aqi: null,
      band: 'Unavailable',
      dominantPollutant: null,
      pollutants,
      note: 'not enough pollutants',
    };
  }

  return {
    aqi: maxSub,
    band: aqiBandLabel(maxSub),
    dominantPollutant: dominant,
    pollutants,
  };
}
