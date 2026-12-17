'use client';

import { useEffect, useState } from 'react';

export type ScreenDebugState = 'loading' | 'empty' | 'stale' | 'partial' | 'error';

/**
 * Reads prefers-reduced-motion once in a single hook and subscribes to OS changes.
 */
export function useReducedMotion(): boolean {
  const [reduced, setReduced] = useState<boolean>(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return false;
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  });

  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    setReduced(mq.matches);
    const onChange = (e: MediaQueryListEvent) => setReduced(e.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  return reduced;
}

/**
 * Reads ?state=loading|empty|stale|partial|error in non-production builds.
 * Stripped out completely by dead-code elimination in production exports.
 */
export function useDebugState(): ScreenDebugState | null {
  const [debugState, setDebugState] = useState<ScreenDebugState | null>(null);

  useEffect(() => {
    if (process.env.NODE_ENV === 'production') return;
    if (typeof window === 'undefined') return;
    const param = new URLSearchParams(window.location.search).get('state');
    if (
      param === 'loading' ||
      param === 'empty' ||
      param === 'stale' ||
      param === 'partial' ||
      param === 'error'
    ) {
      setDebugState(param);
    } else {
      setDebugState(null);
    }
  }, []);

  if (process.env.NODE_ENV === 'production') {
    return null;
  }
  return debugState;
}
