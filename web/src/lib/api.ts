import {
  createDemoConnectionWatch,
  createDemoDepartureWatch,
  deleteDemoUserData,
  previewDemoDeparture,
  resolveDemoAirStations,
  resolveDemoAirWindow,
  resolveDemoAlternatives,
  resolveDemoCurve,
  resolveDemoInterchanges,
  resolveDemoPlaces,
  resolveDemoRailSearch,
  resolveDemoSettings,
  resolveDemoSources,
  resolveDemoStationDetail,
  resolveDemoToday,
  resolveDemoWatch,
  saveDemoSettings,
  switchDemoLeg2,
  toggleDemoAlert,
} from './demoFixtures';
import {
  DEFAULT_PLACE,
  getDemoMode,
  getDeviceId,
  getHomePlace,
  readRouteCache,
  saveLocalSettings,
  writeRouteCache,
} from './device';
import type {
  AirStationsPayload,
  AirWindow,
  AlternativesPayload,
  ApiError,
  FogCurvePayload,
  InterchangeOption,
  PlaceOption,
  SourcesPayload,
  StationDetailPayload,
  TodayPayload,
  TrainSearchHit,
  UserSettings,
  WatchDetailConnection,
  WatchDetailDeparture,
} from './types';

export interface ApiFetchMeta {
  staleFromBrowserCache: boolean;
  cachedAt: string | null;
}

export interface ApiCallResult<T> {
  data: T;
  meta: ApiFetchMeta;
}

const API_BASE = (process.env.NEXT_PUBLIC_API_URL || '').replace(/\/$/, '');

async function requestJson<T>(
  path: string,
  init?: RequestInit,
  offlineFallback?: () => T
): Promise<ApiCallResult<T>> {
  const demo = getDemoMode();
  const deviceId = getDeviceId();

  // If offline demo mode or no API URL configured, serve fixture directly
  if (!API_BASE || (demo && typeof navigator !== 'undefined' && !navigator.onLine)) {
    if (offlineFallback) {
      const data = offlineFallback();
      writeRouteCache(path, data);
      return { data, meta: { staleFromBrowserCache: false, cachedAt: null } };
    }
  }

  if (API_BASE) {
    try {
      const res = await fetch(`${API_BASE}${path}`, {
        ...init,
        headers: {
          'content-type': 'application/json',
          'x-foggy-device': deviceId,
          'x-foggy-demo': demo ? '1' : '0',
          ...(init?.headers ?? {}),
        },
      });
      const json = (await res.json()) as ({ ok: true } & T) | ApiError;
      if (res.ok && json && 'ok' in json && json.ok) {
        writeRouteCache(path, json);
        return {
          data: json as T,
          meta: { staleFromBrowserCache: false, cachedAt: null },
        };
      }
      const errMsg =
        json && 'error' in json ? json.error.message : `Request failed (${res.status})`;
      throw new Error(errMsg);
    } catch (err) {
      if (demo && offlineFallback) {
        const data = offlineFallback();
        writeRouteCache(path, data);
        return { data, meta: { staleFromBrowserCache: false, cachedAt: null } };
      }
      const cached = readRouteCache<T>(path);
      if (cached) {
        return {
          data: cached.data,
          meta: { staleFromBrowserCache: true, cachedAt: cached.savedAt },
        };
      }
      throw err;
    }
  }

  if (offlineFallback) {
    const data = offlineFallback();
    writeRouteCache(path, data);
    return { data, meta: { staleFromBrowserCache: false, cachedAt: null } };
  }
  throw new Error('API endpoint not configured.');
}

export function getActivePlace(): PlaceOption {
  return getHomePlace() ?? DEFAULT_PLACE;
}

export async function fetchToday(place?: PlaceOption) {
  const p = place ?? getActivePlace();
  const q = `?lat=${p.lat}&lng=${p.lng}&label=${encodeURIComponent(p.label)}`;
  return requestJson<TodayPayload>(`/today${q}`, undefined, () => resolveDemoToday(p));
}

export async function fetchFogCurve(place?: PlaceOption) {
  const p = place ?? getActivePlace();
  const q = `?lat=${p.lat}&lng=${p.lng}&label=${encodeURIComponent(p.label)}`;
  return requestJson<FogCurvePayload>(`/fog/curve${q}`, undefined, () => resolveDemoCurve(p));
}

export async function fetchPlaces(query: string) {
  const q = `?q=${encodeURIComponent(query)}`;
  return requestJson<{ places: PlaceOption[] }>(`/places/search${q}`, undefined, () => ({
    places: resolveDemoPlaces(query),
  }));
}

export async function fetchRailSearch(query: string) {
  const q = `?q=${encodeURIComponent(query)}`;
  return requestJson<{
    trains: TrainSearchHit[];
    stations: { code: string; name: string }[];
  }>(`/rail/search${q}`, undefined, () => resolveDemoRailSearch(query));
}

export async function fetchInterchanges(train1: string, train2: string, date: string) {
  const q = `?train1=${encodeURIComponent(train1)}&train2=${encodeURIComponent(train2)}&date=${encodeURIComponent(date)}`;
  return requestJson<{ interchanges: InterchangeOption[] }>(
    `/rail/interchanges${q}`,
    undefined,
    () => ({ interchanges: resolveDemoInterchanges() })
  );
}

export async function createConnectionWatch(input: {
  train1Number: string;
  train2Number: string;
  journeyDate: string;
  interchangeCode: string;
  walkMinutes: number;
  boardingBuffer: number;
}) {
  return requestJson<{ watch: WatchDetailConnection }>(
    '/watches/connection',
    { method: 'POST', body: JSON.stringify(input) },
    () => ({ watch: createDemoConnectionWatch(input) })
  );
}

export async function fetchWatch(id: string) {
  return requestJson<{ watch: WatchDetailConnection | WatchDetailDeparture }>(
    `/watches/${encodeURIComponent(id)}`,
    undefined,
    () => ({ watch: resolveDemoWatch(id) })
  );
}

export async function refreshWatch(id: string) {
  return requestJson<{ watch: WatchDetailConnection | WatchDetailDeparture }>(
    `/watches/${encodeURIComponent(id)}/refresh`,
    { method: 'POST', body: '{}' },
    () => ({ watch: resolveDemoWatch(id) })
  );
}

export async function fetchAlternatives(id: string) {
  return requestJson<AlternativesPayload>(
    `/watches/${encodeURIComponent(id)}/alternatives`,
    undefined,
    () => resolveDemoAlternatives(id)
  );
}

export async function switchAlternativeTrain(id: string, trainNumber: string) {
  return requestJson<{ watch: WatchDetailConnection }>(
    `/watches/${encodeURIComponent(id)}/switch`,
    { method: 'POST', body: JSON.stringify({ trainNumber }) },
    () => ({ watch: switchDemoLeg2(id, trainNumber) })
  );
}

export async function toggleWatchFlipAlert(id: string, enabled: boolean) {
  return requestJson<{ watch: WatchDetailConnection }>(
    `/watches/${encodeURIComponent(id)}/alert`,
    { method: 'POST', body: JSON.stringify({ enabled }) },
    () => ({ watch: toggleDemoAlert(id, enabled) })
  );
}

export async function previewDeparture(input: {
  label: string;
  place: PlaceOption;
  originPlace: PlaceOption;
  deadline: string;
  mode: 'two-wheeler' | 'car' | 'auto';
  arrivalBuffer: number;
  prepMinutes: number;
}) {
  return requestJson<{ plan: WatchDetailDeparture }>(
    '/watches/departure/preview',
    { method: 'POST', body: JSON.stringify(input) },
    () => ({ plan: previewDemoDeparture(input) })
  );
}

export async function createDepartureWatch(input: {
  label: string;
  place: PlaceOption;
  originPlace: PlaceOption;
  deadline: string;
  mode: 'two-wheeler' | 'car' | 'auto';
  arrivalBuffer: number;
  prepMinutes: number;
}) {
  return requestJson<{ watch: WatchDetailDeparture }>(
    '/watches/departure',
    { method: 'POST', body: JSON.stringify(input) },
    () => ({ watch: createDemoDepartureWatch(input) })
  );
}

export async function fetchWakeWatch(id: string) {
  return requestJson<{ watch: WatchDetailDeparture }>(
    `/watches/${encodeURIComponent(id)}/wake`,
    undefined,
    () => {
      const w = resolveDemoWatch(id);
      if (w.kind === 'departure') return { watch: w };
      return {
        watch: previewDemoDeparture({
          label: 'Paper 2, 09:00',
          place: DEFAULT_PLACE,
          deadline: '2026-12-18T09:00:00+05:30',
          mode: 'car',
          arrivalBuffer: 15,
          prepMinutes: 45,
        }),
      };
    }
  );
}

export async function sendWakeToFriend(id: string, email: string) {
  return requestJson<{ sent: boolean }>(
    `/watches/${encodeURIComponent(id)}/wake/send-friend`,
    { method: 'POST', body: JSON.stringify({ email }) },
    () => ({ sent: true })
  );
}

export async function createShareCard(id: string) {
  return requestJson<{ url: string; key: string }>(
    `/watches/${encodeURIComponent(id)}/share`,
    { method: 'POST', body: '{}' },
    () => ({ url: '', key: 'local-demo' })
  );
}

export async function fetchAirStations(place?: PlaceOption) {
  const p = place ?? getActivePlace();
  const q = `?lat=${p.lat}&lng=${p.lng}&label=${encodeURIComponent(p.label)}`;
  return requestJson<AirStationsPayload>(
    `/air/stations${q}`,
    undefined,
    () => resolveDemoAirStations(p)
  );
}

export async function fetchAirWindow(
  activity: 'fielding' | 'batting' | 'running',
  place?: PlaceOption
) {
  const p = place ?? getActivePlace();
  const q = `?lat=${p.lat}&lng=${p.lng}&label=${encodeURIComponent(p.label)}&activity=${activity}&duration=90`;
  return requestJson<AirWindow & { demoMode: boolean }>(
    `/air/window${q}`,
    undefined,
    () => resolveDemoAirWindow(p, activity)
  );
}

export async function scheduleAirReminder(input: {
  placeLabel: string;
  slotStart: string;
  slotEnd: string;
  aqi: number;
  leadMinutes?: number;
}) {
  return requestJson<{ scheduled: boolean; remindAt: string }>(
    '/air/window/remind',
    { method: 'POST', body: JSON.stringify(input) },
    () => ({
      scheduled: true,
      remindAt: input.slotStart,
    })
  );
}

export async function fetchStationDetail(stationId: string, place?: PlaceOption) {
  const p = place ?? getActivePlace();
  const q = `?lat=${p.lat}&lng=${p.lng}&label=${encodeURIComponent(p.label)}`;
  return requestJson<StationDetailPayload>(
    `/air/station/${encodeURIComponent(stationId)}${q}`,
    undefined,
    () => resolveDemoStationDetail(stationId)
  );
}

export async function fetchSettings() {
  return requestJson<{ settings: UserSettings }>(
    '/settings',
    undefined,
    () => ({ settings: resolveDemoSettings() })
  );
}

export async function updateSettings(patch: Partial<UserSettings>) {
  const local = saveDemoSettings(patch);
  try {
    return await requestJson<{ settings: UserSettings }>(
      '/settings',
      { method: 'PUT', body: JSON.stringify(local) },
      () => ({ settings: local })
    );
  } catch (err) {
    saveLocalSettings(local);
    throw err;
  }
}

export async function deleteAllSettings() {
  deleteDemoUserData();
  return requestJson<{ deleted: boolean }>(
    '/settings',
    { method: 'DELETE' },
    () => ({ deleted: true })
  );
}

export async function fetchSources() {
  return requestJson<SourcesPayload>(
    '/sources',
    undefined,
    () => resolveDemoSources()
  );
}
