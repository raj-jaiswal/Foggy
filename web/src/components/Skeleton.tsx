'use client';

import React, { useEffect, useRef, useState } from 'react';
import { useReducedMotion } from '@/lib/motion';

export function Skeleton({
  className = '',
  height = 20,
  width = '100%',
}: {
  className?: string;
  height?: number;
  width?: number | string;
}) {
  return (
    <div
      aria-hidden="true"
      className={`rounded-[var(--radius-sm)] bg-[var(--skel)] ${className}`}
      style={{ height: `${height}px`, width }}
    />
  );
}

/**
 * Transition 12.1: Skeleton and real content share the exact same grid cell.
 * Responses resolving within 150ms skip the skeleton completely.
 */
export function SkeletonHandoff({
  loading,
  minHeight,
  skeleton,
  children,
}: {
  loading: boolean;
  minHeight: number;
  skeleton: React.ReactNode;
  children: React.ReactNode;
}) {
  const reducedMotion = useReducedMotion();
  const mountTimeRef = useRef<number>(Date.now());
  const [showSkeleton, setShowSkeleton] = useState<boolean>(false);
  const [hasLoadedOnce, setHasLoadedOnce] = useState<boolean>(!loading);

  useEffect(() => {
    if (!loading) {
      setShowSkeleton(false);
      setHasLoadedOnce(true);
      return;
    }
    mountTimeRef.current = Date.now();
    const timer = window.setTimeout(() => {
      setShowSkeleton(true);
    }, 150);
    return () => window.clearTimeout(timer);
  }, [loading]);

  if (reducedMotion) {
    return (
      <div
        className="relative"
        style={{ minHeight: `${minHeight}px` }}
        aria-busy={loading ? 'true' : undefined}
      >
        {loading ? skeleton : children}
      </div>
    );
  }

  const skeletonVisible = loading && showSkeleton;
  const contentVisible = !loading && (hasLoadedOnce || Date.now() - mountTimeRef.current >= 0);

  return (
    <div
      className="relative grid grid-cols-1 grid-rows-1"
      style={{ minHeight: `${minHeight}px` }}
      aria-busy={loading ? 'true' : undefined}
    >
      <div
        className="col-start-1 row-start-1"
        style={{
          opacity: skeletonVisible ? 1 : 0,
          pointerEvents: skeletonVisible ? 'auto' : 'none',
          transition: 'opacity var(--dur-2) var(--ease-out)',
        }}
      >
        {skeleton}
      </div>
      <div
        className="col-start-1 row-start-1"
        style={{
          opacity: contentVisible ? 1 : 0,
          pointerEvents: contentVisible ? 'auto' : 'none',
          transition: 'opacity var(--dur-3) var(--ease-out)',
        }}
      >
        {children}
      </div>
    </div>
  );
}
