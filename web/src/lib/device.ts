const STORAGE_KEY = 'foggy.device';
const TOKEN_PATTERN = /^[A-Za-z0-9_-]{43}$/;

export type DeviceTokenResult =
  | { ok: true; token: string }
  | { ok: false; code: 'CRYPTO_UNAVAILABLE' | 'STORAGE_UNAVAILABLE'; message: string };

function encodeBase64Url(bytes: Uint8Array): string {
  let binary = '';
  for (const byte of bytes) {
    binary += String.fromCharCode(byte);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

/** Return the 43-char base64url device bearer token from localStorage, or explain why saving is unavailable. */
export function getOrCreateDeviceToken(): DeviceTokenResult {
  if (
    typeof window === 'undefined' ||
    typeof window.crypto === 'undefined' ||
    typeof window.crypto.getRandomValues !== 'function'
  ) {
    return {
      ok: false,
      code: 'CRYPTO_UNAVAILABLE',
      message: 'Browser cryptography is unavailable, so this device cannot create a watch token.',
    };
  }

  let storage: Storage;
  try {
    storage = window.localStorage;
    const probeKey = `${STORAGE_KEY}.probe`;
    storage.setItem(probeKey, '1');
    storage.removeItem(probeKey);
  } catch {
    return {
      ok: false,
      code: 'STORAGE_UNAVAILABLE',
      message: 'Browser localStorage is unavailable or blocked, so saved watches cannot be stored on this device.',
    };
  }

  try {
    const existing = storage.getItem(STORAGE_KEY);
    if (existing && TOKEN_PATTERN.test(existing)) {
      return { ok: true, token: existing };
    }
    if (existing && !TOKEN_PATTERN.test(existing)) {
      return {
        ok: false,
        code: 'STORAGE_UNAVAILABLE',
        message: 'Stored device token is invalid and was not rotated automatically.',
      };
    }

    const bytes = new Uint8Array(32);
    window.crypto.getRandomValues(bytes);
    const token = encodeBase64Url(bytes);
    if (!TOKEN_PATTERN.test(token)) {
      return {
        ok: false,
        code: 'CRYPTO_UNAVAILABLE',
        message: 'Could not encode a valid device token.',
      };
    }
    storage.setItem(STORAGE_KEY, token);
    return { ok: true, token };
  } catch {
    return {
      ok: false,
      code: 'STORAGE_UNAVAILABLE',
      message: 'Could not access localStorage to read or store the device token.',
    };
  }
}

/** Verify the API base uses HTTPS, or loopback HTTP for local development only. */
export function isAllowedTokenOrigin(apiBase: string): boolean {
  try {
    const parsed = new URL(apiBase === '/api' ? window.location.origin : apiBase);
    if (parsed.protocol === 'https:') {
      return true;
    }
    if (parsed.protocol === 'http:') {
      return (
        parsed.hostname === 'localhost' ||
        parsed.hostname === '127.0.0.1' ||
        parsed.hostname === '[::1]'
      );
    }
    return false;
  } catch {
    return false;
  }
}
