import { PLACE_OPTIONS } from './fixtures';

/** A place Foggy can forecast for: a label for display and the coordinates behind it. */
export type Place = { label: string; lat: number; lng: number; cpcbCity: string };

// Places chosen through search or the device location are kept for the session,
// because the rest of the app still identifies a place by its label.
const registry = new Map<string, Place>();

export function registerPlace(place: Place): Place {
  registry.set(place.label, place);
  return place;
}

/** Resolve a label to coordinates: searched places first, then the built-in list. */
export function resolvePlace(label: string | null | undefined): Place {
  if (!label) return PLACE_OPTIONS[0];
  const known = registry.get(label);
  if (known) return known;
  return (
    PLACE_OPTIONS.find((option) => option.label === label || option.cpcbCity === label) ?? PLACE_OPTIONS[0]
  );
}

function validLabel(label: string) {
  return label.length <= 120 && /\p{L}/u.test(label) && /^[\p{L}\p{M}\p{N} .,'\u2019()&\u2013-]+$/u.test(label);
}

function coordinate(value: string | null, limit: number) {
  if (!value || !/^[+-]?(?:\d+\.?\d*|\.\d+)$/.test(value)) return null;
  const n = Number(value);
  return Math.abs(n) <= limit ? n : null;
}

/** Keep known shortcuts and fully specified search results. Repair broken shared URLs in place. */
export function parsePlace(search: string): Place {
  const params = new URLSearchParams(search);
  const keys = ['place', 'city', 'lat', 'lng'];
  const fallback = PLACE_OPTIONS[0];
  if (!keys.some(key => params.has(key))) return fallback;

  const label = params.get('place')?.trim() ?? '';
  const city = params.get('city')?.trim() || label;
  const known = PLACE_OPTIONS.find(p => p.label === label || p.cpcbCity === label);
  const lat = coordinate(params.get('lat'), 90);
  const lng = coordinate(params.get('lng'), 180);
  if (keys.every(key => params.getAll(key).length <= 1) && validLabel(label) && validLabel(city)) {
    if (known) {
      const noCoords = !params.has('lat') && !params.has('lng');
      if ((noCoords || (lat === known.lat && lng === known.lng)) &&
          (!params.has('city') || city === known.cpcbCity)) return known;
    } else if (lat !== null && lng !== null) {
      return registerPlace({ label, lat, lng, cpcbCity: city });
    }
  }

  if (typeof window !== 'undefined' && window.location.search === search) {
    for (const key of keys) params.delete(key);
    for (const [key, value] of new URLSearchParams(placeQuery(fallback))) params.set(key, value);
    window.history.replaceState(window.history.state, '', `?${params}${window.location.hash}`);
  }
  return fallback;
}

export function stationHref(place: Place): string {
  const city = encodeURIComponent(place.cpcbCity || place.label);
  return `/air/?city=${city}&lat=${place.lat}&lng=${place.lng}`;
}

/** Build the query string that carries a place between screens. */
export function placeQuery(place: Place): string {
  const params = new URLSearchParams({
    place: place.label,
    lat: place.lat.toFixed(4),
    lng: place.lng.toFixed(4),
    city: place.cpcbCity,
  });
  return params.toString();
}

/**
 * Look up Indian places by name. Open-Meteo geocoding needs no key, sends
 * Access-Control-Allow-Origin, and countryCode=IN keeps results inside India.
 * Any failure returns an empty list rather than throwing.
 */
export async function searchPlaces(query: string, signal?: AbortSignal): Promise<Place[]> {
  const name = query.trim();
  if (name.length < 2) return [];
  const url = `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(
    name,
  )}&count=5&language=en&format=json&countryCode=IN`;
  try {
    const timeout = AbortSignal.timeout(8000);
    const response = await fetch(url, { signal: signal ? AbortSignal.any([signal, timeout]) : timeout });
    if (!response.ok) return [];
    const payload: unknown = await response.json();
    const results =
      payload && typeof payload === 'object' && Array.isArray((payload as { results?: unknown }).results)
        ? ((payload as { results: unknown[] }).results as Array<Record<string, unknown>>)
        : [];
    const places: Place[] = [];
    for (const row of results) {
      const label = typeof row.name === 'string' ? row.name : '';
      const admin = typeof row.admin1 === 'string' ? row.admin1 : '';
      if (!label || typeof row.latitude !== 'number' || typeof row.longitude !== 'number') continue;
      places.push({
        label: admin ? `${label}, ${admin}` : label,
        lat: row.latitude,
        lng: row.longitude,
        cpcbCity: label,
      });
    }
    return places;
  } catch {
    return [];
  }
}
