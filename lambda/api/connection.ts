import type { ApiResult, ConnectionPreview } from '../../packages/types/index.ts';
import { previewConnection } from '../core/connection.ts';
import fixture from '../fixtures/connection.json' with { type: 'json' };

/** Resolve only the explicit synthetic scenario, keeping timetable and estimate fields separate. */
export function connectionResponse(query: Record<string, string> = {},
  dataMode: 'fixtures' | 'live'): ApiResult<ConnectionPreview & {
    source: 'synthetic fixture' | 'unavailable';
    asOf?: string;
    timetable?: { arrival: string; departure: string };
  }> {
  if (dataMode !== 'fixtures' || query.fixture !== 'ddu' ||
      Object.keys(query).some(key => !['fixture', 'delayMinutes'].includes(key))) {
    return {
      ok: true, dataMode, source: 'unavailable', verdict: 'cannot confirm',
      reason: 'No verified rail inputs. Only fixture=ddu and optional delayMinutes are supported in fixture mode.',
    };
  }
  const raw = query.delayMinutes;
  const delay = raw === undefined ? undefined : /^\d+$/.test(raw) ? Number(raw) : NaN;
  return {
    ok: true, dataMode, source: 'synthetic fixture', asOf: fixture.asOf,
    timetable: { arrival: fixture.arrival.scheduled, departure: fixture.departure.scheduled },
    ...previewConnection(fixture, delay),
  };
}
