import type { ApiResult, DepartureInput, DeparturePreview } from '../../packages/types/index.ts';
import { coordinates, osrmMinutes, routeUnavailable } from '../adapters/osrm.ts';
import { previewDeparture } from '../core/departure.ts';

function minutes(raw: string | undefined) {
  return raw !== undefined && /^\d+$/.test(raw) ? Number(raw) : Number.NaN;
}

/** Resolve explicitly requested driving times before calculating the preview. */
export async function departureResponse(query: Record<string, string> = {},
  dataMode: 'fixtures' | 'live'): Promise<ApiResult<DeparturePreview>> {
  const { routeSource, deadline } = query;
  if ((routeSource === 'manual' || routeSource === 'osrm' || routeSource === 'mappls' ||
      (routeSource === 'fixture' && dataMode === 'fixtures')) && deadline) {
    const allowances = {
      bufferMinutes: minutes(query.bufferMinutes),
      prepMinutes: minutes(query.prepMinutes),
      fogExtraMinutes: minutes(query.fogExtraMinutes ?? '0'),
      parkAndWalkMinutes: minutes(query.parkAndWalkMinutes ?? '0'),
    };
    let routeMinutes = minutes(query.routeMinutes);
    if (routeSource === 'osrm') {
      const pair = coordinates(query);
      if (!pair) return {ok:false,error:{code:'INVALID_DEPARTURE',retryable:false,
        message:'Supply valid originLat, originLng, destLat and destLng coordinates for OSRM.'}};
      const estimate = await osrmMinutes(pair);
      if (estimate === null) return {ok:false,error:{
        code:'ROUTE_UNAVAILABLE',message:routeUnavailable,retryable:true,
      }};
      routeMinutes = estimate;
    }
    const input: DepartureInput = {deadline,routeSource,routeMinutes,...allowances};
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
