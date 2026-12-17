'use client';

import React from 'react';
import { Skeleton } from './Skeleton';

export type StateVariant = 'loading' | 'empty' | 'stale' | 'partial' | 'error';

export function StateBlock({
  variant,
  title,
  body,
  action,
}: {
  variant: StateVariant;
  title: string;
  body: string;
  action?: { label: string; onClick: () => void };
}) {
  if (variant === 'loading') {
    return (
      <div
        className="flex flex-col gap-3 rounded-[var(--radius)] border border-[var(--line)] bg-[var(--surface)] p-4"
        aria-busy="true"
      >
        <Skeleton height={18} width="45%" />
        <Skeleton height={14} width="85%" />
        <Skeleton height={14} width="65%" />
      </div>
    );
  }

  const isEmpty = variant === 'empty';
  const isError = variant === 'error';
  const isStale = variant === 'stale';

  const borderClass = isError
    ? 'border-[var(--blocked)]'
    : 'border-[var(--line)]';
  const bgClass =
    variant === 'partial' ? 'bg-[var(--accent-tint)]' : 'bg-[var(--surface)]';

  return (
    <div
      className={`rounded-[var(--radius)] border ${borderClass} ${bgClass} p-4`}
      role={isError ? 'alert' : 'status'}
    >
      <div className={`flex flex-col gap-2 ${isEmpty ? 'items-center text-center' : 'items-start text-left'}`}>
        <div className="flex items-center gap-2">
          <span
            className="material-symbols-rounded"
            style={{
              color: isError
                ? 'var(--blocked)'
                : isStale
                  ? 'var(--muted)'
                  : 'var(--ink)',
            }}
            aria-hidden="true"
          >
            {isError
              ? 'error_outline'
              : isStale
                ? 'schedule'
                : variant === 'partial'
                  ? 'info'
                  : 'radio_button_unchecked'}
          </span>
          <h3 className="type-h3">{title}</h3>
        </div>
        <p className={`type-body ${isStale ? 'text-[var(--muted)]' : 'text-[var(--text)]'}`}>
          {body}
        </p>
        {action ? (
          <button
            type="button"
            onClick={action.onClick}
            className="mt-2 min-h-[44px] rounded-[var(--radius)] border border-[var(--line)] bg-[var(--surface)] px-4 type-body font-semibold text-[var(--ink)] active:bg-[var(--skel)]"
          >
            {action.label}
          </button>
        ) : null}
      </div>
    </div>
  );
}
