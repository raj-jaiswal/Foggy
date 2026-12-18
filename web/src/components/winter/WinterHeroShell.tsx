'use client';

import type { CSSProperties, ReactNode } from 'react';
import { PixelSnowflake } from '@/components/winter/PixelDoodles';
import { SnowfallCanvas } from '@/components/winter/SnowfallCanvas';

export interface WinterHeroShellProps {
  children: ReactNode;
  variant?: 'hero' | 'compact';
  className?: string;
}

export const pageContainerClass = 'mx-auto w-full max-w-[1280px] px-5 sm:px-8 lg:px-12';

const HERO_FLAKES: readonly { pos: string; size: string; delay: string; hideMobile?: boolean }[] = [
  { pos: 'left-[4%] top-[18%]', size: 'w-6 h-6 opacity-80', delay: '0s', hideMobile: true },
  { pos: 'left-[38%] top-[8%]', size: 'w-4 h-4 opacity-65', delay: '-1.3s', hideMobile: true },
  { pos: 'right-[5%] top-[14%]', size: 'w-9 h-9 opacity-85', delay: '-2.1s' },
  { pos: 'right-[22%] bottom-[22%]', size: 'w-5 h-5 opacity-70', delay: '-3.4s', hideMobile: true },
];

const COMPACT_FLAKES: readonly { pos: string; size: string; delay: string }[] = [
  { pos: 'right-[4%] top-[18%]', size: 'w-7 h-7 opacity-80', delay: '-0.8s' },
  { pos: 'right-[16%] bottom-[22%]', size: 'w-4 h-4 opacity-65', delay: '-2.2s' },
];

/**
 * Full-bleed winter sky banner with layered glows, floating pixel snowflakes,
 * and the interactive SnowfallCanvas over a spacious 1280px inner container.
 */
export function WinterHeroShell({
  children,
  variant = 'compact',
  className = '',
}: WinterHeroShellProps) {
  const isHero = variant === 'hero';
  const flakes = isHero ? HERO_FLAKES : COMPACT_FLAKES;

  return (
    <section
      className={`bg-winter-sky relative isolate w-full border-b border-line ${
        isHero ? 'pt-6 pb-16 sm:pt-8 sm:pb-20' : 'pt-5 pb-12 sm:pt-7 sm:pb-14'
      }`}
    >
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden">
        {flakes.map((flake) => (
          <span
            key={flake.pos}
            style={{ animationDelay: flake.delay } as CSSProperties}
            className={`absolute animate-prize-float motion-reduce:animate-none ${flake.pos} ${
              'hideMobile' in flake && flake.hideMobile ? 'max-sm:hidden' : ''
            }`}
          >
            <PixelSnowflake className={flake.size} />
          </span>
        ))}
        <SnowfallCanvas warmupTicks={isHero ? 320 : 180} />
      </div>

      <div className={`relative z-20 ${pageContainerClass} ${className}`}>{children}</div>
    </section>
  );
}
