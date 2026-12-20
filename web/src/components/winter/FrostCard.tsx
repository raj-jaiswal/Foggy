import Link from 'next/link';
import type { ReactNode } from 'react';

export type FrostTone = 'ice' | 'ember' | 'safe' | 'blocked';

const TONE_CLASSES: Record<FrostTone, string> = {
  ice: 'border-white/85 bg-white/78',
  ember: 'border-ember/45 bg-ember-tint/92',
  safe: 'border-safe/35 bg-safe-tint/92',
  blocked: 'border-blocked/35 bg-blocked-tint/92',
};

export interface FrostCardProps {
  children: ReactNode;
  tone?: FrostTone;
  snowLedge?: boolean;
  className?: string;
}

/** Spacious frosted glass card that optionally catches snow inside WinterHeroShell. */
export function FrostCard({
  children,
  tone = 'ice',
  snowLedge = false,
  className = '',
}: FrostCardProps) {
  return (
    <div
      data-snow-ledge={snowLedge ? 'true' : undefined}
      className={`rounded-[var(--radius-card)] border p-6 shadow-[var(--shadow-one)] backdrop-blur-md sm:p-7 ${TONE_CLASSES[tone]} ${className}`}
    >
      {children}
    </div>
  );
}

export interface SnowHoverCardProps {
  href: string;
  children: ReactNode;
  className?: string;
  prefetch?: boolean;
}

/** Interactive frosted link card with buoyant snow-hover lift and icy top highlight. */
export function SnowHoverCard({
  href,
  children,
  className = '',
  prefetch,
}: SnowHoverCardProps) {
  return (
    <Link
      href={href}
      prefetch={prefetch}
      className={`group snow-hover-card frost-glass block rounded-[var(--radius-card)] p-5 sm:p-6 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent ${className}`}
    >
      {children}
    </Link>
  );
}
