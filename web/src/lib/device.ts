import type { PlaceOption, UserSettings } from './types';

const KEY_DEVICE = 'foggy:deviceId';
const KEY_DEMO = 'foggy:demoMode';
const KEY_PLACE = 'foggy:homePlace';
const KEY_SETTINGS = 'foggy:settings';
const KEY_PREP = 'foggy:prepMinutes';
const KEY_LOCAL_WATCHES = 'foggy:localWatches';

export const DEFAULT_PLACE: PlaceOption = {
  lat: 25.5941,
  lng: 85.1376,
  label: 'Patna',
  subtitle: 'Bihar',
};

export function getDeviceId(): string {
  if (typeof window === 'undefined') return 'ssr-device';
  let id = window.localStorage.getItem(KEY_DEVICE);
  if (!id) {
    id =
      typeof crypto !== 'undefined' && crypto.randomUUID
        ? `dev-${crypto.randomUUID().slice(0, 12)}`
        : `dev-${Math.random().toString(36).slice(2, 14)}`;
    window.localStorage.setItem(KEY_DEVICE, id);
  }
  return id;
}

export function getDemoMode(): boolean {
  if (typeof window === 'undefined') return false;
  const raw = window.localStorage.getItem(KEY_DEMO);
  if (raw === null) {
    // Default to demo mode when no API URL is configured so static preview works out of the box
    return !process.env.NEXT_PUBLIC_API_URL;
  }
  return raw === '1';
}

export function setDemoMode(enabled: boolean): void {
  if (typeof window === 'undefined') return;
  window.localStorage.setItem(KEY_DEMO, enabled ? '1' : '0');
}

export function getHomePlace(): PlaceOption | null {
  if (typeof window === 'undefined') return null;
  const raw = window.localStorage.getItem(KEY_PLACE);
  if (!raw) return null;
  try {
    return JSON.parse(raw) as PlaceOption;
  } catch {
    return null;
  }
}

export function setHomePlace(place: PlaceOption): void {
  if (typeof window === 'undefined') return;
  window.localStorage.setItem(KEY_PLACE, JSON.stringify(place));
}

export function getPrepMinutes(): number {
  if (typeof window === 'undefined') return 45;
  const raw = Number(window.localStorage.getItem(KEY_PREP));
  return Number.isFinite(raw) && raw >= 10 ? raw : 45;
}

export function setPrepMinutes(minutes: number): void {
  if (typeof window === 'undefined') return;
  window.localStorage.setItem(KEY_PREP, String(minutes));
}

export function getDefaultSettings(): UserSettings {
  return {
    deviceId: getDeviceId(),
    homePlace: getHomePlace(),
    savedPlaces: [
      { lat: 25.6127, lng: 85.1376, label: 'Gandhi Maidan, Patna', subtitle: 'Exam & transit hub' },
      { lat: 25.6039, lng: 85.1372, label: 'Patna Junction (PNBE)', subtitle: 'Railway station' },
      { lat: 28.6419, lng: 77.2219, label: 'New Delhi (NDLS)', subtitle: 'Railway station' },
    ],
    prepMinutes: getPrepMinutes(),
    probabilityThreshold: 80,
    wakeChangeThresholdMinutes: 10,
    airWindowLeadMinutes: 20,
    quietHoursStart: '22:30',
    quietHoursEnd: '04:30',
    email: '',
    demoMode: getDemoMode(),
  };
}

export function getLocalSettings(): UserSettings {
  const base = getDefaultSettings();
  if (typeof window === 'undefined') return base;
  const raw = window.localStorage.getItem(KEY_SETTINGS);
  if (!raw) return base;
  try {
    return { ...base, ...(JSON.parse(raw) as Partial<UserSettings>) };
  } catch {
    return base;
  }
}

export function saveLocalSettings(settings: UserSettings): void {
  if (typeof window === 'undefined') return;
  window.localStorage.setItem(KEY_SETTINGS, JSON.stringify(settings));
  setDemoMode(settings.demoMode);
  setPrepMinutes(settings.prepMinutes);
  if (settings.homePlace) setHomePlace(settings.homePlace);
}

export function readRouteCache<T>(routeKey: string): { data: T; savedAt: string } | null {
  if (typeof window === 'undefined') return null;
  const raw = window.localStorage.getItem(`foggy:cache:${getDeviceId()}:${routeKey}`);
  if (!raw) return null;
  try {
    return JSON.parse(raw) as { data: T; savedAt: string };
  } catch {
    return null;
  }
}

export function writeRouteCache<T>(routeKey: string, data: T): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(
      `foggy:cache:${getDeviceId()}:${routeKey}`,
      JSON.stringify({ data, savedAt: new Date().toISOString() })
    );
  } catch {
    // Storage quota full: ignore
  }
}

export function getLocalWatches<T>(): T[] {
  if (typeof window === 'undefined') return [];
  const raw = window.localStorage.getItem(KEY_LOCAL_WATCHES);
  if (!raw) return [];
  try {
    return JSON.parse(raw) as T[];
  } catch {
    return [];
  }
}

export function saveLocalWatches<T>(items: T[]): void {
  if (typeof window === 'undefined') return;
  window.localStorage.setItem(KEY_LOCAL_WATCHES, JSON.stringify(items));
}

export function clearAllLocalData(): void {
  if (typeof window === 'undefined') return;
  const keys: string[] = [];
  for (let i = 0; i < window.localStorage.length; i++) {
    const k = window.localStorage.key(i);
    if (k && k.startsWith('foggy:')) keys.push(k);
  }
  for (const k of keys) window.localStorage.removeItem(k);
}
