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

/**
 * Read a place from a query string. A searched place travels as label plus
 * coordinates, so a reload or a shared link keeps the same point; anything else
 * falls back to a built-in label.
 */
export function parsePlace(search: string): Place {
  const params = new URLSearchParams(search);
  const label = params.get('place')?.trim();
  const lat = Number(params.get('lat'));
  const lng = Number(params.get('lng'));
  const usable =
    Boolean(label) &&
    Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    Math.abs(lat) <= 90 &&
    Math.abs(lng) <= 180 &&
    !(lat === 0 && lng === 0);
  if (usable) {
    return registerPlace({
      label: label as string,
      lat,
      lng,
      cpcbCity: params.get('city')?.trim() || (label as string),
    });
  }
  return resolvePlace(label);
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
