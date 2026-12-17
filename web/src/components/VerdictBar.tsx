'use client';

import Link from 'next/link';
import React from 'react';
import { ProgressButton } from './MotionControls';

/**
 * The single shadowed element allowed per screen (Section 10.3 & 10.4).
 * Sticky bottom, 72px tall, one sentence and one button.
 */
export function VerdictBar({
  sentence,
  actionLabel,
  outcomeLabel,
  href,
  onAction,
  tone = 'accent',
}: {
  sentence: string;
  actionLabel: string;
  outcomeLabel?: string;
  href?: string;
  onAction?: () => Promise<boolean | void>;
  tone?: 'accent' | 'safe' | 'blocked';
}) {
  const dotColor =
    tone === 'safe'
      ? 'var(--safe)'
      : tone === 'blocked'
        ? 'var(--blocked)'
        : 'var(--accent-soft)';

  return (
    <div
      className="sticky bottom-0 z-20 flex min-h-[72px] w-full items-center justify-between gap-3 border-t border-[var(--line)] bg-[var(--surface)] px-4 py-3"
      style={{ boxShadow: 'var(--shadow-one)' }}
    >
      <div className="flex min-w-0 items-center gap-2">
        <span
          className="h-2 w-2 shrink-0 rounded-full"
          style={{ backgroundColor: dotColor }}
          aria-hidden="true"
        />
        <span className="type-small truncate font-medium text-[var(--ink)]">
          {sentence}
        </span>
      </div>

      {href ? (
        <Link
          href={href}
          className="inline-flex min-h-[48px] shrink-0 items-center justify-center rounded-[var(--radius)] bg-[var(--accent)] px-4 type-body font-semibold text-white"
        >
          {actionLabel}
        </Link>
      ) : onAction ? (
        <ProgressButton
          label={actionLabel}
          outcomeLabel={outcomeLabel ?? 'Done'}
          onAction={onAction}
          className="shrink-0"
        />
      ) : null}
    </div>
  );
}
