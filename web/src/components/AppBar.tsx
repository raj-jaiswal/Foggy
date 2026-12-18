'use client';

import Link from 'next/link';
import { useState } from 'react';
import { PLACE_OPTIONS } from '@/lib/fixtures';

export interface AppBarProps {
  placeLabel: string;
  onSelectPlace?: (placeLabel: string) => void;
}

/** Render the top app bar with a place picker. */
export function AppBar({ placeLabel, onSelectPlace }: AppBarProps) {
  const [open, setOpen] = useState(false);

  const handleSelect = (label: string) => {
    setOpen(false);
    if (onSelectPlace) {
      onSelectPlace(label);
    }
  };

  return (
    <header className="relative pt-3 pb-2">
      <div className="flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => setOpen((prev) => !prev)}
          aria-expanded={open}
          aria-haspopup="listbox"
          aria-label={`Selected place: ${placeLabel}. Open place picker`}
          className="inline-flex min-h-11 min-w-11 items-center gap-1 rounded-[var(--radius-sm)] pr-2 text-left text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
        >
          <span className="type-h3">{placeLabel}</span>
          <span className="foggy-icon text-ink" aria-hidden="true">
            {open ? 'expand_less' : 'expand_more'}
          </span>
        </button>
        <Link href="/settings/" className="type-small inline-flex min-h-11 items-center gap-1.5 underline underline-offset-4">
          <span aria-hidden="true" className="foggy-icon">settings</span>
          Settings
        </Link>
      </div>

      {open ? (
        <div
          role="listbox"
          aria-label="Places"
          className="mt-1 rounded-[var(--radius-card)] border border-line bg-surface p-1"
        >
          {PLACE_OPTIONS.map((option) => {
            const selected = option.label === placeLabel;
            return (
              <button
                key={option.label}
                type="button"
                role="option"
                aria-selected={selected}
                onClick={() => handleSelect(option.label)}
                className={`flex min-h-11 w-full items-center justify-between rounded-[var(--radius-sm)] px-3 text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent ${
                  selected ? 'bg-accent-tint text-ink' : 'text-text'
                }`}
              >
                <span className="type-body">{option.label}</span>
                {selected ? (
                  <span className="foggy-icon text-accent" aria-hidden="true">
                    check
                  </span>
                ) : null}
              </button>
            );
          })}
        </div>
      ) : null}
    </header>
  );
}
