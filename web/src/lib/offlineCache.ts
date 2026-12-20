export interface CachedEntry<T> {
  savedAt: string;
  value: T;
}

const PREFIX = 'foggy-cache:';

/** Store a read-only offline snapshot in localStorage. Never throws in restricted browsers. */
export function writeOfflineCache<T>(key: string, value: T): void {
  if (typeof window === 'undefined') return;
  try {
    const entry: CachedEntry<T> = { savedAt: new Date().toISOString(), value };
    window.localStorage.setItem(`${PREFIX}${key}`, JSON.stringify(entry));
  } catch {
    // Ignore storage quota or private-browsing errors.
  }
}

/** Read a previously saved offline snapshot if present and parseable. */
export function readOfflineCache<T>(key: string): CachedEntry<T> | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(`${PREFIX}${key}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as CachedEntry<T>;
    if (!parsed || typeof parsed.savedAt !== 'string' || !('value' in parsed)) return null;
    return parsed;
  } catch {
    return null;
  }
}
