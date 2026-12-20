import { aqiBand } from '../core/aqi.ts';
import type { StationSnapshot } from '../../packages/types/fixtureViews.ts';

// Synthetic CPCB sub-indices, not concentrations or station observations.
const pollutants = ['PM2.5', 'PM10', 'NO2', 'SO2', 'CO', 'O3'];
const rows = [
  ['river', 'River Gardens', 8, 'Moderate', [162, 113, 52, 18, 23, 64]],
  ['gate', 'East Gate', 17, 'Poor', [181, 225, 64, 25, 41, 95]],
  ['park', 'Orchard Park', 60, 'Satisfactory', [73, 62, 30, 11, 16, 89]],
  ['junction', 'Market Junction', 61, 'Very poor', [312, 241, 122, 46, 52, 88]],
  ['lake', 'Lake Road', 39, 'Moderate', [118, 144, 68, 29, 31, 76]],
  ['hill', 'Hill Colony', 96, 'Good', [42, 34, 19, 8, 14, 36]],
] as const;

export function airStations(now: number): StationSnapshot[] {
  return rows.map(([id,name,minutes,band,indices]) => {
    const values = pollutants.map((name,i) => ({name,value:indices[i],subIndex:indices[i],band:aqiBand(indices[i])}));
    const highest = values.reduce((a,b) => a.value >= b.value ? a : b);
    return {
      id, name, band, scale:'CPCB', stale:minutes > 60, age:`${minutes} min ago`,
      updatedAt:new Date(now - minutes * 60000).toISOString(),
      aqi:highest.value, dominant:highest.name, pollutants:values,
    };
  });
}
