'use client';

import Link from 'next/link';
import React from 'react';

export function AppBar({
  title,
  backHref,
  rightHref,
  rightIcon,
  rightLabel,
  demoMode,
  onTitleClick,
  showChevron = false,
}: {
  title: string;
  backHref?: string;
  rightHref?: string;
  rightIcon?: string;
  rightLabel?: string;
  demoMode?: boolean;
  onTitleClick?: () => void;
  showChevron?: boolean;
}) {
  return (
    <header className="w-full border-b border-[var(--line)] bg-[var(--bg)]">
      {demoMode ? (
        <div className="border-b border-[var(--line)] bg-[var(--accent-tint)] px-4 py-1 type-small text-[var(--ink)]">
          Demo mode: recorded data
        </div>
      ) : null}
      <div className="flex min-h-[56px] items-center justify-between px-4 py-2">
        <div className="flex min-w-0 items-center gap-2">
          {backHref ? (
            <Link
              href={backHref}
              aria-label="Back"
              className="inline-flex min-h-[44px] min-w-[44px] -ml-2 items-center justify-center rounded-[var(--radius)] text-[var(--ink)] active:bg-[var(--skel)]"
            >
              <span className="material-symbols-rounded" aria-hidden="true">
                arrow_back
              </span>
            </Link>
          ) : null}

          {onTitleClick ? (
            <button
              type="button"
              onClick={onTitleClick}
              className="inline-flex min-h-[44px] items-center gap-1 text-left"
            >
              <span className="type-h3 truncate">{title}</span>
              {showChevron ? (
                <span className="material-symbols-rounded text-[var(--ink)]" aria-hidden="true">
                  expand_more
                </span>
              ) : null}
            </button>
          ) : (
            <span className="type-h3 truncate">{title}</span>
          )}
        </div>

        <div className="flex items-center gap-1">
          {rightHref && rightIcon ? (
            <Link
              href={rightHref}
              aria-label={rightLabel || 'Settings'}
              className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-[var(--radius)] text-[var(--ink)] active:bg-[var(--skel)]"
            >
              <span className="material-symbols-rounded" aria-hidden="true">
                {rightIcon}
              </span>
            </Link>
          ) : rightHref && rightLabel ? (
            <Link
              href={rightHref}
              className="inline-flex min-h-[44px] items-center px-2 type-small font-semibold text-[var(--accent)]"
            >
              {rightLabel}
            </Link>
          ) : null}
        </div>
      </div>
    </header>
  );
}
