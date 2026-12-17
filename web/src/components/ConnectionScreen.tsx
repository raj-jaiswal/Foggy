'use client';

import type { ApiResult } from '@foggy/types';
import Link from 'next/link';
import { type FormEvent, useEffect, useRef, useState } from 'react';
import { StateBlock } from '@/components/StateBlock';
import {
  type ConnectionPreviewPayload,
  fetchConnectionPreview,
  getApiBase,
} from '@/lib/api';
import { formatIstDateTime, formatIstHour } from '@/lib/forecastText';

function formatMarginText(marginMinutes: number): string {
  if (marginMinutes >= 0) {
    return `${marginMinutes} ${marginMinutes === 1 ? 'minute' : 'minutes'} to spare`;
  }
  const shortBy = Math.abs(marginMinutes);
  return `${shortBy} ${shortBy === 1 ? 'minute' : 'minutes'} short.`;
}

function parseDelayMinutes(raw: string): number | null {
  const trimmed = raw.trim();
  if (!/^\d+$/.test(trimmed)) {
    return null;
  }
  const value = Number(trimmed);
  if (!Number.isSafeInteger(value) || value < 0 || value > 1440) {
    return null;
  }
  return value;
}

/** Render the Connection preview as a railway timetable wired to GET /connection/preview. */
export function ConnectionScreen() {
  const [delayInput, setDelayInput] = useState('0');
  const [activeDelay, setActiveDelay] = useState<number | undefined>(undefined);
  const [loading, setLoading] = useState(false);
  const [validationError, setValidationError] = useState<string | null>(null);
  const [result, setResult] = useState<ApiResult<ConnectionPreviewPayload> | null>(null);
  const delayInputRef = useRef<HTMLInputElement>(null);
  const requestSeqRef = useRef(0);
  const abortRef = useRef<AbortController | null>(null);

  const apiBase = getApiBase();

  const runFetch = (delay: number | undefined) => {
    if (!apiBase) {
      setLoading(false);
      setResult(null);
      return;
    }
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    const seq = ++requestSeqRef.current;

    setLoading(true);
    setResult(null);

    fetchConnectionPreview(delay, controller.signal).then((res) => {
      if (!controller.signal.aborted && seq === requestSeqRef.current) {
        setResult(res);
        setLoading(false);
      }
    });
  };

  useEffect(() => {
    if (!apiBase) {
      setLoading(false);
      setResult(null);
      return;
    }
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    const seq = ++requestSeqRef.current;

    setLoading(true);
    setResult(null);

    fetchConnectionPreview(undefined, controller.signal).then((res) => {
      if (!controller.signal.aborted && seq === requestSeqRef.current) {
        setResult(res);
        setLoading(false);
      }
    });

    return () => controller.abort();
  }, [apiBase]);

  const applyDelay = (nextDelay: number | undefined, inputText: string) => {
    setValidationError(null);
    setDelayInput(inputText);
    setActiveDelay(nextDelay);
    runFetch(nextDelay);
  };

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const parsed = parseDelayMinutes(delayInput);
    if (parsed === null) {
      abortRef.current?.abort();
      setValidationError('Enter a whole number from 0 to 1440 minutes.');
      setResult(null);
      setLoading(false);
      delayInputRef.current?.focus();
      return;
    }
    const nextDelay = parsed === 0 ? undefined : parsed;
    setValidationError(null);
    setActiveDelay(nextDelay);
    runFetch(nextDelay);
  };

  const payload = !loading && !validationError && result?.ok ? result : null;
  const apiError = !loading && !validationError && result && !result.ok ? result.error : null;

  const isConfirmed = payload && payload.verdict !== 'cannot confirm';
  const verdictHeadline = !apiBase
    ? 'Connection preview unavailable.'
    : validationError
      ? 'Invalid delay input.'
      : loading
        ? 'Checking connection timetable.'
        : apiError
          ? 'Connection preview unavailable.'
          : payload?.verdict === 'cannot confirm'
            ? 'Cannot confirm connection.'
            : isConfirmed
              ? formatMarginText(payload.marginMinutes)
              : 'Cannot confirm connection.';

  const verdictReason = !apiBase
    ? 'NEXT_PUBLIC_API_BASE is not configured.'
    : validationError
      ? validationError
      : loading
        ? 'Waiting for GET /connection/preview.'
        : apiError
          ? apiError.message
          : payload
            ? payload.reason
            : 'Waiting for GET /connection/preview.';

  return (
    <main className="space-y-6 py-4">
      <header className="space-y-3 border-b border-line pb-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <Link
            href="/"
            className="inline-flex min-h-11 items-center gap-1 type-body text-ink underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
          >
            <span className="foggy-icon" aria-hidden="true">
              arrow_back
            </span>
            <span>Back to Today</span>
          </Link>

          <Link
            href="/watch/connection/new/"
            className="inline-flex min-h-11 items-center px-2 type-small text-ink underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
          >
            Try S4 connection setup
          </Link>
        </div>

        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <span className="type-data-small text-ink">
            Mode:{' '}
            {payload
              ? payload.dataMode === 'live'
                ? 'Live'
                : 'Synthetic demo'
              : 'Unavailable'}
          </span>
          <span className="type-data-small text-muted">
            Source: {payload ? payload.source : 'unavailable'}
          </span>
          {payload?.asOf ? (
            <span className="type-data-small text-muted">
              As of {formatIstDateTime(payload.asOf)}
            </span>
          ) : null}
        </div>
      </header>

      <section aria-label="Connection verdict" className="space-y-3 border-b border-line pb-6">
        <p className="type-label">
          {loading
            ? 'Verdict: checking'
            : isConfirmed
              ? `Verdict: ${payload.verdict} · Basis: ${payload.basis}`
              : 'Verdict: cannot confirm'}
        </p>
        <h1
          className={`type-editorial ${
            payload?.verdict === 'short'
              ? 'text-blocked'
              : payload?.verdict === 'fits'
                ? 'text-ink'
                : 'text-muted'
          }`}
        >
          {verdictHeadline}
        </h1>
        <p className="type-body max-w-[62ch] text-text">{verdictReason}</p>
      </section>

      <section aria-label="Delay simulation" className="space-y-3 border-b border-line pb-6">
        <div className="space-y-1">
          <h2 className="type-label">Incoming train delay simulation</h2>
          <p className="type-small text-muted">
            Simulates extra delay on the incoming leg without altering the original fixture estimate.
          </p>
        </div>

        <form onSubmit={handleSubmit} noValidate className="space-y-2">
          <div className="flex flex-wrap items-end gap-3">
            <button
              type="button"
              onClick={() => applyDelay(undefined, '0')}
              className={`inline-flex min-h-11 items-center justify-center rounded-[var(--radius-sm)] border px-3 type-small font-medium focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent ${
                activeDelay === undefined && !validationError
                  ? 'border-ink bg-accent-tint text-ink'
                  : 'border-line bg-surface text-text'
              }`}
            >
              Fixture baseline (0 min)
            </button>

            <button
              type="button"
              onClick={() => applyDelay(15, '15')}
              className={`inline-flex min-h-11 items-center justify-center rounded-[var(--radius-sm)] border px-3 type-small font-medium focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent ${
                activeDelay === 15 && !validationError
                  ? 'border-ink bg-accent-tint text-ink'
                  : 'border-line bg-surface text-text'
              }`}
            >
              +15 min simulated delay
            </button>

            <label className="block space-y-1">
              <span className="type-label block">Custom delay (min)</span>
              <input
                ref={delayInputRef}
                type="number"
                inputMode="numeric"
                min={0}
                max={1440}
                step={1}
                aria-invalid={Boolean(validationError)}
                aria-describedby={validationError ? 'delay-input-error' : undefined}
                value={delayInput}
                onChange={(e) => {
                  setDelayInput(e.target.value);
                  if (validationError) {
                    setValidationError(null);
                  }
                }}
                className="min-h-11 w-28 rounded-[var(--radius-sm)] border border-line bg-surface px-3 type-data text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
              />
            </label>

            <button
              type="submit"
              disabled={loading}
              className="inline-flex min-h-11 items-center justify-center rounded-[var(--radius-card)] bg-accent px-5 type-body font-semibold text-white disabled:opacity-70 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
            >
              {loading ? 'Simulating' : 'Simulate delay'}
            </button>
          </div>

          {validationError ? (
            <p id="delay-input-error" role="alert" className="type-small text-blocked">
              {validationError}
            </p>
          ) : null}
        </form>
      </section>

      {isConfirmed ? (
        <div className="grid grid-cols-1 gap-8 border-b border-line pb-6 lg:grid-cols-12">
          <section aria-label="Railway timetable" className="space-y-3 lg:col-span-7">
            <h2 className="type-label">Timetable &amp; interchange</h2>

            <div className="border-t border-line">
              <div className="flex items-baseline justify-between gap-4 border-b border-line py-3">
                <div>
                  <p className="type-label">Leg 1 · Incoming arrival at {payload.interchange}</p>
                  <p className="type-body text-ink">
                    {payload.basis === 'simulation'
                      ? `Simulated arrival (+${payload.simulatedDelayMinutes ?? 0} min)`
                      : 'Fixture estimate'}
                  </p>
                  {payload.timetable?.arrival ? (
                    <p className="type-data-small mt-1">
                      Timetable scheduled: {formatIstHour(payload.timetable.arrival)} IST
                    </p>
                  ) : null}
                </div>
                <p className="type-data-display">{formatIstHour(payload.arrival)}</p>
              </div>

              <div className="space-y-2 border-b border-line bg-surface px-3 py-3">
                <p className="type-label">Interchange at {payload.interchange}</p>
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                  <div>
                    <p className="type-data-small">Gap</p>
                    <p className="type-data">{payload.gapMinutes} min</p>
                  </div>
                  <div>
                    <p className="type-data-small">Walk</p>
                    <p className="type-data">{payload.walkMinutes} min</p>
                  </div>
                  <div>
                    <p className="type-data-small">Buffer</p>
                    <p className="type-data">{payload.boardingBufferMinutes} min</p>
                  </div>
                  <div>
                    <p className="type-data-small">Margin</p>
                    <p
                      className={`type-data ${
                        payload.marginMinutes < 0 ? 'text-blocked' : 'text-safe'
                      }`}
                    >
                      {formatMarginText(payload.marginMinutes)}
                    </p>
                  </div>
                </div>
                <p className="type-data-small">
                  Latest arrival to make transfer: {formatIstHour(payload.latestArrival)} IST
                </p>
              </div>

              <div className="flex items-baseline justify-between gap-4 border-b border-line py-3">
                <div>
                  <p className="type-label">Leg 2 · Outgoing departure from {payload.interchange}</p>
                  <p className="type-body text-ink">Fixture estimate</p>
                  {payload.timetable?.departure ? (
                    <p className="type-data-small mt-1">
                      Timetable scheduled: {formatIstHour(payload.timetable.departure)} IST
                    </p>
                  ) : null}
                </div>
                <p className="type-data-display">{formatIstHour(payload.departure)}</p>
              </div>
            </div>
          </section>

          <section aria-label="Backup service" className="space-y-3 lg:col-span-5">
            <h2 className="type-label">Backup option</h2>

            {payload.backup ? (
              <div className="space-y-2 border-t border-b border-line py-3">
                <div className="flex items-baseline justify-between gap-3">
                  <div>
                    <p className="type-h3">
                      {payload.backup.service} ({payload.backup.from} → {payload.backup.to})
                    </p>
                    <p className="type-small text-muted">
                      Illustrative backup, availability unverified.
                    </p>
                  </div>
                  <span className="type-data">{formatIstHour(payload.backup.departure)}</span>
                </div>
              </div>
            ) : (
              <StateBlock
                variant="empty"
                title="No backup listed for this margin."
                body="Backup options are shown only when returned by the connection preview."
              />
            )}

            <p className="type-small text-muted">
              Synthetic demo preview only. It does not check live rail running status, guarantee a
              transfer, or book a seat.
            </p>
          </section>
        </div>
      ) : loading ? (
        <StateBlock
          variant="loading"
          title="Checking connection timetable."
          body="Waiting for GET /connection/preview."
        />
      ) : !validationError ? (
        <StateBlock variant="error" title="Cannot confirm connection." body={verdictReason} />
      ) : null}
    </main>
  );
}
