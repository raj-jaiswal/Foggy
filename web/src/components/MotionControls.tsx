'use client';

import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useReducedMotion } from '@/lib/motion';

/**
 * Transition 12.2: Button to progress.
 * Preserves exact geometry, grows a 2px bottom progress bar to 0.9, snaps to 1 on resolve,
 * and shows the outcome word without ever using a spinner or relabelling "Try again".
 */
export function ProgressButton({
  label,
  outcomeLabel = 'Done',
  onAction,
  variant = 'primary',
  disabled = false,
  className = '',
}: {
  label: string;
  outcomeLabel?: string;
  onAction: () => Promise<boolean | void>;
  variant?: 'primary' | 'secondary';
  disabled?: boolean;
  className?: string;
}) {
  const reducedMotion = useReducedMotion();
  const [phase, setPhase] = useState<'idle' | 'working' | 'showBar' | 'done'>('idle');
  const startTimeRef = useRef<number>(0);

  async function handleClick() {
    if (disabled || phase !== 'idle') return;
    startTimeRef.current = Date.now();
    setPhase('working');

    const barDelay = window.setTimeout(() => {
      setPhase((cur) => (cur === 'working' ? 'showBar' : cur));
    }, 150);

    try {
      const result = await onAction();
      window.clearTimeout(barDelay);
      if (result === false) {
        setPhase('idle');
        return;
      }
      setPhase('done');
      window.setTimeout(() => {
        setPhase('idle');
      }, 900);
    } catch {
      window.clearTimeout(barDelay);
      setPhase('idle');
    }
  }

  const isBusy = phase !== 'idle';
  const baseStyle =
    variant === 'primary'
      ? 'bg-[var(--accent)] text-white border border-transparent'
      : 'bg-[var(--surface)] text-[var(--ink)] border border-[var(--line)]';

  return (
    <button
      type="button"
      disabled={disabled || isBusy}
      aria-busy={isBusy ? 'true' : undefined}
      onClick={handleClick}
      className={`relative min-h-[48px] overflow-hidden rounded-[var(--radius)] px-4 type-body font-semibold disabled:opacity-60 ${baseStyle} ${className}`}
    >
      <span
        className={phase === 'working' && reducedMotion ? 'type-data text-current' : ''}
        style={{
          transition: reducedMotion ? 'none' : 'opacity var(--dur-1) var(--ease-out)',
          opacity: phase === 'showBar' ? 0.2 : 1,
        }}
      >
        {phase === 'done'
          ? outcomeLabel
          : isBusy && reducedMotion
            ? 'Working'
            : label}
      </span>
      {!reducedMotion && (phase === 'showBar' || phase === 'done') ? (
        <span
          aria-hidden="true"
          className={`pointer-events-none absolute inset-x-0 bottom-0 h-[2px] ${
            variant === 'primary' ? 'bg-white/30' : 'bg-[var(--ink)]/30'
          } ${phase === 'showBar' ? 'foggy-progress-grow' : ''}`}
          style={
            phase === 'done'
              ? {
                  transform: 'scaleX(1)',
                  transformOrigin: 'left',
                  opacity: 0,
                  transition:
                    'transform var(--dur-1) var(--ease-out), opacity var(--dur-2) var(--ease-out)',
                }
              : undefined
          }
        />
      ) : null}
    </button>
  );
}

/**
 * Transition 12.3: Tap pill glide.
 * Closed choice of up to 5 options with a single measured sliding indicator.
 */
export function TapPillGroup<T extends string | number>({
  options,
  value,
  onChange,
  ariaLabel,
}: {
  options: { value: T; label: string }[];
  value: T;
  onChange: (val: T) => void;
  ariaLabel: string;
}) {
  const reducedMotion = useReducedMotion();
  const containerRef = useRef<HTMLDivElement | null>(null);
  const btnRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const [pressedIdx, setPressedIdx] = useState<number | null>(null);
  const [pillStyle, setPillStyle] = useState<{ x: number; width: number }>({
    x: 0,
    width: 0,
  });
  const [enableTransition, setEnableTransition] = useState(false);

  const selectedIndex = Math.max(
    0,
    options.findIndex((o) => o.value === value)
  );

  useLayoutEffect(() => {
    const btn = btnRefs.current[selectedIndex];
    if (!btn) return;
    setPillStyle({ x: btn.offsetLeft, width: btn.offsetWidth });
  }, [selectedIndex, options.length]);

  useEffect(() => {
    if (reducedMotion) return;
    const raf = window.requestAnimationFrame(() => setEnableTransition(true));
    return () => window.cancelAnimationFrame(raf);
  }, [reducedMotion]);

  return (
    <div
      ref={containerRef}
      role="radiogroup"
      aria-label={ariaLabel}
      className="relative inline-flex w-full rounded-[var(--radius)] border border-[var(--line)] bg-[var(--surface)] p-1"
    >
      {pillStyle.width > 0 ? (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute top-1 bottom-1 left-0 rounded-[var(--radius-sm)] border border-[var(--line)] bg-[var(--accent-tint)]"
          style={{
            width: `${pillStyle.width}px`,
            transform: `translateX(${pillStyle.x}px)`,
            transition:
              enableTransition && !reducedMotion
                ? 'transform var(--dur-2) var(--ease-in-out), width var(--dur-2) var(--ease-in-out)'
                : 'none',
          }}
        />
      ) : null}

      {options.map((opt, idx) => {
        const selected = idx === selectedIndex;
        const pressed = pressedIdx === idx;
        return (
          <button
            key={String(opt.value)}
            ref={(el) => {
              btnRefs.current[idx] = el;
            }}
            type="button"
            role="radio"
            aria-checked={selected}
            onPointerDown={() => setPressedIdx(idx)}
            onPointerUp={() => setPressedIdx(null)}
            onPointerLeave={() => setPressedIdx(null)}
            onClick={() => onChange(opt.value)}
            className={`relative z-10 flex min-h-[44px] flex-1 items-center justify-center rounded-[var(--radius-sm)] px-3 type-small font-semibold ${
              pressed && !selected ? 'bg-[var(--skel)]' : 'bg-transparent'
            } ${selected ? 'text-[var(--ink)]' : 'text-[var(--muted)]'}`}
            style={{
              transition: reducedMotion
                ? 'none'
                : 'color var(--dur-1) var(--ease-out), background-color var(--dur-1) var(--ease-out)',
            }}
          >
            {opt.label}
          </button>
        );
      })}
    </div>
  );
}

/**
 * Transition 12.4: Search expand.
 * Expands from the field's rect using Web Animations API, preserves typed text,
 * debounces 250ms (>=2 chars), and restores focus on close/Escape.
 */
export function SearchExpandField<T>({
  label,
  placeholder,
  valueText,
  onSearch,
  onSelect,
  renderRow,
  getKey,
}: {
  label: string;
  placeholder: string;
  valueText: string;
  onSearch: (q: string) => Promise<T[]>;
  onSelect: (item: T) => void;
  renderRow: (item: T) => { title: string; subtitle?: string };
  getKey: (item: T) => string;
}) {
  const reducedMotion = useReducedMotion();
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const sheetRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const originRectRef = useRef<DOMRect | null>(null);

  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<T[]>([]);
  const [searching, setSearching] = useState(false);

  useEffect(() => {
    if (!open) return;
    if (query.trim().length < 2) {
      setResults([]);
      return;
    }
    const timer = window.setTimeout(async () => {
      setSearching(true);
      try {
        const hits = await onSearch(query.trim());
        setResults(hits);
      } finally {
        setSearching(false);
      }
    }, 250);
    return () => window.clearTimeout(timer);
  }, [open, query, onSearch]);

  useEffect(() => {
    if (!open) return;
    inputRef.current?.focus();

    if (!reducedMotion && sheetRef.current && originRectRef.current && sheetRef.current.animate) {
      const r = originRectRef.current;
      const sx = Math.max(0.2, r.width / window.innerWidth);
      const sy = Math.max(0.05, r.height / window.innerHeight);
      sheetRef.current.animate(
        [
          {
            transformOrigin: 'top left',
            transform: `translate(${r.left}px, ${r.top}px) scale(${sx}, ${sy})`,
            opacity: 0.7,
          },
          {
            transformOrigin: 'top left',
            transform: 'translate(0px, 0px) scale(1, 1)',
            opacity: 1,
          },
        ],
        { duration: 320, easing: 'cubic-bezier(0.2, 0, 0, 1)' }
      );
    }

    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        closeSheet();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, reducedMotion]);

  function openSheet() {
    if (triggerRef.current) {
      originRectRef.current = triggerRef.current.getBoundingClientRect();
    }
    setOpen(true);
  }

  function closeSheet() {
    if (!reducedMotion && sheetRef.current && originRectRef.current && sheetRef.current.animate) {
      const r = originRectRef.current;
      const sx = Math.max(0.2, r.width / window.innerWidth);
      const sy = Math.max(0.05, r.height / window.innerHeight);
      const anim = sheetRef.current.animate(
        [
          { transformOrigin: 'top left', transform: 'translate(0px, 0px) scale(1, 1)', opacity: 1 },
          {
            transformOrigin: 'top left',
            transform: `translate(${r.left}px, ${r.top}px) scale(${sx}, ${sy})`,
            opacity: 0,
          },
        ],
        { duration: 240, easing: 'cubic-bezier(0.2, 0, 0, 1)' }
      );
      anim.onfinish = () => {
        setOpen(false);
        triggerRef.current?.focus();
      };
      return;
    }
    setOpen(false);
    window.requestAnimationFrame(() => triggerRef.current?.focus());
  }

  return (
    <div className="flex flex-col gap-1">
      <span className="type-label">{label}</span>
      <button
        ref={triggerRef}
        type="button"
        onClick={openSheet}
        className="flex min-h-[48px] w-full items-center justify-between rounded-[var(--radius)] border border-[var(--line)] bg-[var(--surface)] px-4 text-left"
      >
        <span className={valueText ? 'type-body text-[var(--ink)]' : 'type-body text-[var(--muted)]'}>
          {valueText || placeholder}
        </span>
        <span className="material-symbols-rounded text-[var(--muted)]" aria-hidden="true">
          search
        </span>
      </button>

      {open ? (
        <div
          ref={sheetRef}
          role="dialog"
          aria-modal="true"
          aria-label={label}
          className="fixed inset-0 z-50 flex flex-col bg-[var(--bg)]"
        >
          <div className="mx-auto flex w-full max-w-[680px] flex-col p-4">
            <div className="flex min-h-[48px] items-center gap-2 rounded-[var(--radius)] border border-[var(--line)] bg-[var(--surface)] px-3">
              <span className="material-symbols-rounded text-[var(--muted)]" aria-hidden="true">
                search
              </span>
              <input
                ref={inputRef}
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={placeholder}
                className="h-[44px] flex-1 bg-transparent type-body text-[var(--ink)] outline-none placeholder:text-[var(--muted)]"
              />
              <button
                type="button"
                onClick={closeSheet}
                className="min-h-[44px] px-2 type-small font-semibold text-[var(--accent)]"
              >
                Close
              </button>
            </div>

            <div className="mt-4 divide-y divide-[var(--line)] rounded-[var(--radius)] border border-[var(--line)] bg-[var(--surface)]">
              {query.trim().length < 2 ? (
                <div className="p-4 type-small">Type at least 2 characters to search.</div>
              ) : searching ? (
                <div className="p-4 type-small">Searching...</div>
              ) : results.length === 0 ? (
                <div className="p-4 type-small">No matching results.</div>
              ) : (
                results.map((item, idx) => {
                  const row = renderRow(item);
                  return (
                    <button
                      key={getKey(item)}
                      type="button"
                      onClick={() => {
                        onSelect(item);
                        closeSheet();
                      }}
                      className="flex min-h-[56px] w-full flex-col items-start justify-center px-4 py-2 text-left active:bg-[var(--skel)]"
                      style={
                        !reducedMotion && idx < 3
                          ? {
                              transition: `opacity var(--dur-2) var(--ease-out) ${idx * 20}ms, transform var(--dur-2) var(--ease-out) ${idx * 20}ms`,
                            }
                          : undefined
                      }
                    >
                      <span className="type-data">{row.title}</span>
                      {row.subtitle ? (
                        <span className="type-small">{row.subtitle}</span>
                      ) : null}
                    </button>
                  );
                })
              )}
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}

/**
 * Transition 12.5: Toggle squash.
 * 44x26 track (--line -> --ink), 22px knob with 18px travel and 220ms --ease-squash.
 * Minimum 44x44px hit target. Accent colour never appears on the switch.
 */
export function ToggleSwitch({
  checked,
  onToggle,
  label,
  disabled = false,
}: {
  checked: boolean;
  onToggle: (next: boolean) => void | Promise<void>;
  label: string;
  disabled?: boolean;
}) {
  const reducedMotion = useReducedMotion();
  const knobRef = useRef<HTMLSpanElement | null>(null);
  const [animating, setAnimating] = useState(false);

  function handleClick() {
    if (disabled) return;
    const next = !checked;
    onToggle(next);

    if (!reducedMotion && knobRef.current && knobRef.current.animate) {
      setAnimating(true);
      const fromX = checked ? 18 : 0;
      const toX = next ? 18 : 0;
      const midX = (fromX + toX) / 2;
      const anim = knobRef.current.animate(
        [
          { transform: `translateX(${fromX}px) scaleX(1) scaleY(1)` },
          { transform: `translateX(${midX}px) scaleX(1.18) scaleY(0.92)`, offset: 0.45 },
          { transform: `translateX(${toX}px) scaleX(1) scaleY(1)` },
        ],
        {
          duration: 220,
          easing: 'cubic-bezier(0.32, 1.4, 0.56, 1)',
        }
      );
      anim.onfinish = () => setAnimating(false);
    }
  }

  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={handleClick}
      className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center bg-transparent p-0 disabled:opacity-50"
    >
      <span
        className="relative inline-flex h-[26px] w-[44px] items-center rounded-[13px] p-[2px]"
        style={{
          backgroundColor: checked ? 'var(--ink)' : 'var(--line)',
          transition: reducedMotion
            ? 'none'
            : 'background-color var(--dur-2) var(--ease-out)',
        }}
      >
        <span
          ref={knobRef}
          className="block h-[22px] w-[22px] rounded-full bg-[var(--surface)]"
          style={{
            transform: animating
              ? undefined
              : `translateX(${checked ? 18 : 0}px)`,
          }}
        />
      </span>
    </button>
  );
}
