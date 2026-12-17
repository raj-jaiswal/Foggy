import type { ApiResult, DepartureInput, DeparturePreview } from '../../packages/types/index.ts';
import { previewDeparture } from '../core/departure.ts';

function minutes(raw: string | undefined) {
  return raw !== undefined && /^\d+$/.test(raw) ? Number(raw) : Number.NaN;
}

/** Validate query inputs and return a preview using only the supplied route estimate. */
export function departureResponse(query: Record<string, string> = {},
  dataMode: 'fixtures' | 'live'): ApiResult<DeparturePreview> {
  const { routeSource, deadline } = query;
  if ((routeSource === 'manual' || routeSource === 'osrm' || routeSource === 'mappls' ||
      (routeSource === 'fixture' && dataMode === 'fixtures')) && deadline) {
    const input: DepartureInput = {
      deadline, routeSource,
      routeMinutes: minutes(query.routeMinutes),
      bufferMinutes: minutes(query.bufferMinutes),
      prepMinutes: minutes(query.prepMinutes),
      fogExtraMinutes: minutes(query.fogExtraMinutes ?? '0'),
      parkAndWalkMinutes: minutes(query.parkAndWalkMinutes ?? '0'),
    };
    const preview = previewDeparture(input);
    if (preview) return { ok: true, dataMode, ...preview };
  }
  return {
    ok: false,
    error: {
      code: 'INVALID_DEPARTURE',
      message: 'Supply a dated IST deadline (+05:30), positive routeMinutes, routeSource (manual, osrm, mappls or fixture in fixture mode), bufferMinutes and prepMinutes. Use nonnegative whole minutes.',
      retryable: false,
    },
  };
}
