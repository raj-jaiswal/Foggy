import type { ApiResult, DepartureInput, DeparturePreview } from '../../packages/types/index.ts';
import { mapplsMinutes, routeUnavailable as mapplsUnavailable } from '../adapters/mappls.ts';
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
    if (dataMode === 'live' && Date.parse(deadline) <= Date.now()) {
      return {ok:false,error:{code:'INVALID_DEPARTURE',retryable:false,
        message:'Choose a future arrival date and time in IST.'}};
    }
    const allowances = {
      bufferMinutes: minutes(query.bufferMinutes),
      prepMinutes: minutes(query.prepMinutes),
      fogExtraMinutes: minutes(query.fogExtraMinutes ?? '0'),
      parkAndWalkMinutes: minutes(query.parkAndWalkMinutes ?? '0'),
    };
    let routeMinutes = minutes(query.routeMinutes);
    if (routeSource === 'osrm' || routeSource === 'mappls') {
      const isMappls = routeSource === 'mappls';
      const pair = coordinates(query);
      if (!pair) return {ok:false,error:{code:'INVALID_DEPARTURE',retryable:false,
        message:`Supply valid originLat, originLng, destLat and destLng coordinates for ${isMappls ? 'Mappls' : 'OSRM'}.`}};
      const estimate = await (isMappls ? mapplsMinutes : osrmMinutes)(pair);
      if (estimate === null) return {ok:false,error:{
        code:'ROUTE_UNAVAILABLE',message:isMappls ? mapplsUnavailable : routeUnavailable,retryable:true,
      }};
      routeMinutes = estimate;
    }
    if (routeMinutes > 1440) return {ok:false,error:{code:'INVALID_DEPARTURE',retryable:false,
      message:'Enter a route time of at most 1440 minutes.'}};
    const input: DepartureInput = {deadline,routeSource,routeMinutes,...allowances};
    const preview = previewDeparture(input);
    if (preview) return { ok: true, dataMode, ...preview };
  }
  return {
    ok: false,
    error: {
      code: 'INVALID_DEPARTURE',
      message: 'Enter a valid IST date and time, positive travel minutes or valid route coordinates, and nonnegative whole minutes for each allowance.',
      retryable: false,
    },
  };
}
