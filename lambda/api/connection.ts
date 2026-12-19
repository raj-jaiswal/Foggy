import type { ApiResult, ConnectionPreview } from '../../packages/types/index.ts';
import { previewConnection } from '../core/connection.ts';
import fixture from '../fixtures/connection.json' with { type: 'json' };

/** Resolve only the explicit synthetic scenario, keeping timetable and estimate fields separate. */
export function connectionResponse(query: Record<string, string> = {},
  dataMode: 'fixtures' | 'live'): ApiResult<ConnectionPreview & {
    source: 'synthetic fixture' | 'unavailable';
    asOf?: string;
    timetable?: { arrival: string; departure: string; estimatedArrival: string };
  }> {
  const example = query.example === 'ddu';
  if ((!example && (dataMode !== 'fixtures' || query.fixture !== 'ddu')) ||
      Object.keys(query).some(key => ![example ? 'example' : 'fixture', 'delayMinutes'].includes(key))) {
    return {
      ok: true, dataMode, source: 'unavailable', verdict: 'cannot confirm',
      reason: 'No verified rail inputs. Use example=ddu to try the synthetic transfer.',
    };
  }
  const raw = query.delayMinutes;
  const delay = raw === undefined ? undefined : /^\d+$/.test(raw) ? Number(raw) : NaN;
  return {
    ok: true, dataMode: 'fixtures', source: 'synthetic fixture', asOf: fixture.asOf,
    timetable: { arrival: fixture.arrival.scheduled, estimatedArrival: fixture.arrival.estimated, departure: fixture.departure.scheduled },
    ...previewConnection(fixture, delay),
  };
}
