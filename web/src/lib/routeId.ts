'use client';

/**
 * Resolves a dynamic route parameter in static-export builds where CloudFront
 * rewrites unknown dynamic IDs to the `_` pre-rendered shell.
 */
export function resolveDynamicId(paramId: string | string[] | undefined, segmentIndexFromStart: number): string {
  const raw = Array.isArray(paramId) ? paramId[0] : paramId;
  if (typeof window !== 'undefined') {
    const parts = window.location.pathname.split('/').filter(Boolean);
    const fromUrl = parts[segmentIndexFromStart];
    if (fromUrl && fromUrl !== '_') {
      return decodeURIComponent(fromUrl);
    }
  }
  return raw && raw !== '_' ? decodeURIComponent(raw) : 'demo-conn-1';
}
