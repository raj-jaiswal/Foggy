import type { DepartureRequest } from '@foggy/types';
import { driving, validPair, emptyCoords, type RouteForm, routeRequest } from '../components/RouteFields';
import { DEPARTURE_SAMPLE_INPUT } from './demoInputs';

export interface DepartureFormState extends RouteForm {
  deadlineDate: string;
  deadlineTime: string;
  parkAndWalkMinutes: string;
  bufferMinutes: string;
  prepMinutes: string;
  fogExtraMinutes: string;
}

export const INITIAL_DEPARTURE_FORM: DepartureFormState = {
  coords: emptyCoords,
  deadlineDate: '',
  deadlineTime: '09:00',
  routeMinutes: String(DEPARTURE_SAMPLE_INPUT.routeMinutes),
  parkAndWalkMinutes: '0',
  bufferMinutes: '10',
  prepMinutes: '45',
  fogExtraMinutes: '0',
  routeSource: 'manual',
};

export function manualFallback<T extends RouteForm>(form: T): T {
  return { ...form, routeSource: 'manual', routeMinutes: '' };
}

export function initialRoute(search: string): RouteForm {
  const p = new URLSearchParams(search);
  const coords = {
    originLat: p.get('originLat') ?? '',
    originLng: p.get('originLng') ?? '',
    destLat: p.get('destLat') ?? p.get('lat') ?? '',
    destLng: p.get('destLng') ?? p.get('lng') ?? '',
  };
  const { routeMinutes } = INITIAL_DEPARTURE_FORM;
  const destination = validPair(coords.destLat, coords.destLng);
  return { coords, routeMinutes, routeSource: destination ? 'mappls' : 'manual' };
}

export function watchRoute(form: RouteForm, estimate?: number, destination?: { lat: number; lng: number } | null) {
  const route = routeRequest(form);
  if (!route || route.routeSource === 'fixture') return null;
  if ('originLat' in route) {
    if (route.routeSource === 'osrm') return { ...route, routeId: 'osrm', routeSource: 'osrm' as const };
    if (!estimate || !Number.isSafeInteger(estimate) || estimate < 1 || estimate > 1440) return null;
    return { ...route, routeId: 'mappls', routeSource: 'mappls' as const, routeMinutes: estimate };
  }
  return {
    routeSource: 'manual' as const, routeId: 'manual', routeMinutes: route.routeMinutes,
    ...(destination && { destLat: destination.lat, destLng: destination.lng }),
  };
}

export const SAMPLE_DEPARTURE_FORM: DepartureFormState = {
  coords: emptyCoords,
  deadlineDate: DEPARTURE_SAMPLE_INPUT.deadline.slice(0, 10),
  deadlineTime: DEPARTURE_SAMPLE_INPUT.deadline.slice(11, 16),
  routeMinutes: String(DEPARTURE_SAMPLE_INPUT.routeMinutes),
  parkAndWalkMinutes: String(DEPARTURE_SAMPLE_INPUT.parkAndWalkMinutes ?? 0),
  bufferMinutes: String(DEPARTURE_SAMPLE_INPUT.bufferMinutes),
  prepMinutes: String(DEPARTURE_SAMPLE_INPUT.prepMinutes),
  fogExtraMinutes: String(DEPARTURE_SAMPLE_INPUT.fogExtraMinutes ?? 0),
  routeSource: 'fixture',
};

function parseWholeMinute(raw: string): number | null {
  if (!/^\d+$/.test(raw.trim())) return null;
  return Number(raw.trim());
}

export function validateDepartureForm(
  form: DepartureFormState,
): { ok: true; input: DepartureRequest } | { ok: false; error: string } {
  const route = routeRequest(form);
  if (!route) {
    return {
      ok: false,
      error: driving(form.routeSource) ? 'Enter both valid coordinate pairs.' : 'Enter a whole route time from 1 to 1440 minutes.',
    };
  }
  const parkAndWalkMinutes = parseWholeMinute(form.parkAndWalkMinutes);
  const bufferMinutes = parseWholeMinute(form.bufferMinutes);
  const prepMinutes = parseWholeMinute(form.prepMinutes);
  const fogExtraMinutes = parseWholeMinute(form.fogExtraMinutes);

  if (
    !form.deadlineDate ||
    !form.deadlineTime ||
    parkAndWalkMinutes === null ||
    bufferMinutes === null ||
    prepMinutes === null ||
    fogExtraMinutes === null
  ) {
    return {
      ok: false,
      error:
        'Enter a valid IST date and time, a positive whole-minute route estimate, and non-negative whole minutes for walk, buffer, prep, and fog assumption.',
    };
  }

  const deadline = `${form.deadlineDate}T${form.deadlineTime}:00+05:30`;
  if (!(Date.parse(deadline) > Date.now())) {
    return { ok: false, error: 'Choose a future arrival date and time in IST.' };
  }

  return {
    ok: true,
    input: {
      deadline,
      ...route,
      parkAndWalkMinutes,
      bufferMinutes,
      prepMinutes,
      fogExtraMinutes,
    },
  };
}
