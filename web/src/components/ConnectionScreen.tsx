'use client';

import { Icon } from '@/components/Icon';
import type { ApiResult } from '@foggy/types';
import Link from 'next/link';
import { type FormEvent, useEffect, useRef, useState } from 'react';
import { ConnectionTimetableCard } from '@/components/ConnectionTimetableCard';
import { StateBlock } from '@/components/StateBlock';
import { FrostCard } from '@/components/winter/FrostCard';
import { PixelTrain } from '@/components/winter/PixelDoodles';
import {
  btnPrimaryClass,
  btnSecondaryClass,
  pillToggleClass,
  winterInputClass,
} from '@/components/winter/PlayfulControls';
import { pageContainerClass, WinterHeroShell } from '@/components/winter/WinterHeroShell';
import {
  type ConnectionPreviewPayload,
  fetchConnectionPreview,
  getApiBase,
} from '@/lib/api';
import { formatIstDateTime } from '@/lib/forecastText';

function formatMarginText(marginMinutes: number): string {
  if (marginMinutes >= 0) {
    return `${marginMinutes} ${marginMinutes === 1 ? 'minute' : 'minutes'} to spare`;
  }
  const shortBy = Math.abs(marginMinutes);
  return `${shortBy} ${shortBy === 1 ? 'minute' : 'minutes'} short.`;
}

function parseDelayMinutes(raw: string): number | null {
  const trimmed = raw.trim();
  if (!/^\d+$/.test(trimmed)) return null;
  const value = Number(trimmed);
  if (!Number.isSafeInteger(value) || value < 0 || value > 1440) return null;
  return value;
}

/** Render the Connection preview as a spacious winter railway timetable. */
export function ConnectionScreen({ initialPreview }: { initialPreview: ApiResult<ConnectionPreviewPayload> }) {
  const [delayInput, setDelayInput] = useState('0');
  const [activeDelay, setActiveDelay] = useState<number | undefined>(undefined);
  const [loading, setLoading] = useState(false);
  const [validationError, setValidationError] = useState<string | null>(null);
  const [result, setResult] = useState<ApiResult<ConnectionPreviewPayload> | null>(initialPreview);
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

    fetchConnectionPreview(delay, controller.signal, true).then((res) => {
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

    // Keep the exported example visible while refreshing the baseline.
    fetchConnectionPreview(undefined, controller.signal, true).then((res) => {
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

  const invitation = payload?.source === 'unavailable' && payload.dataMode === 'live';
  const verdictHeadline = invitation ? 'Can you make the transfer at DDU?' : !apiBase
    ? 'Connection preview unavailable'
    : validationError
      ? 'Please check your delay input'
      : loading
        ? 'Checking your transfer timing…'
        : apiError
          ? 'Connection preview unavailable'
          : isConfirmed
            ? formatMarginText(payload.marginMinutes)
            : 'Cannot confirm this connection';

  const verdictReason = invitation
    ? 'Try the synthetic timetable below or set up a custom watch to check real trains.'
    : !apiBase
    ? 'Connect to the Foggy server to preview train connections.'
    : validationError
      ? validationError
      : loading
        ? 'Calculating arrival and walking margins…'
        : apiError
          ? apiError.message
          : payload
            ? payload.reason
            : 'Checking timetable…';

  return (
    <main className="w-full">
      <WinterHeroShell variant="compact" className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Link href="/" className={btnSecondaryClass}>
            <Icon name="back" />
            <span>Back to Today</span>
          </Link>
          <Link href="/watch/connection/new/" className={btnSecondaryClass}>
            Set up a custom transfer watch
          </Link>
        </div>

        <p className="type-small text-ink/80">
          Worked example · Synthetic inputs at DDU
          {payload?.asOf ? ` · As of ${formatIstDateTime(payload.asOf)}` : ''}
        </p>

        <button type="button" className={btnPrimaryClass} disabled={loading}
          onClick={() => applyDelay(undefined, '0')}>Try the worked example</button>

        <FrostCard
          snowLedge
          tone={payload?.verdict === 'short' ? 'blocked' : payload?.verdict === 'fits' ? 'safe' : 'ice'}
        >
          <section aria-label="Connection verdict" className="flex items-start justify-between gap-6">
            <div className="space-y-2">
              <p className="type-label">
                {loading
                  ? 'Checking transfer…'
                  : isConfirmed
                    ? `Transfer outlook: ${payload.verdict === 'fits' ? 'Looks doable' : 'Too tight'}`
                    : 'Transfer outlook'}
              </p>
              <h1
                className={`type-editorial type-verdict ${
                  payload?.verdict === 'short'
                    ? 'text-blocked'
                    : payload?.verdict === 'fits'
                      ? 'text-safe'
                      : 'text-muted'
                }`}
              >
                {verdictHeadline}
              </h1>
              <p className="type-body max-w-[65ch] text-text">{verdictReason}</p>
              <p className="type-small text-muted">Unofficial Indian Railways data</p>
            </div>
            <PixelTrain className="hidden h-14 w-16 shrink-0 sm:block" />
          </section>
        </FrostCard>
      </WinterHeroShell>

      <div className={`${pageContainerClass} space-y-8 py-10`}>
        <FrostCard className="space-y-4">
          <section aria-label="Delay simulation" className="space-y-4">
            <div className="space-y-1">
              <h2 className="type-h3">Try an incoming train delay</h2>
              <p className="type-small text-muted">
                See how an extra delay on the first train affects your transfer margin without changing the original timetable.
              </p>
            </div>

            <form onSubmit={handleSubmit} noValidate className="space-y-3">
              <div className="flex flex-wrap items-end gap-3">
                <button
                  type="button"
                  onClick={() => applyDelay(undefined, '0')}
                  className={pillToggleClass(activeDelay === undefined && !validationError)}
                >
                  Original estimate (+0 min)
                </button>

                <button
                  type="button"
                  onClick={() => applyDelay(15, '15')}
                  className={pillToggleClass(activeDelay === 15 && !validationError)}
                >
                  +15 min delay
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
                      if (validationError) setValidationError(null);
                    }}
                    className={`${winterInputClass} w-32`}
                  />
                </label>

                <button type="submit" disabled={loading} className={btnPrimaryClass}>
                  {loading ? 'Checking…' : 'Simulate delay'}
                </button>
              </div>

              {validationError ? (
                <p id="delay-input-error" role="alert" className="type-small font-medium text-blocked">
                  {validationError}
                </p>
              ) : null}
            </form>
          </section>
        </FrostCard>

        {isConfirmed ? (
          <ConnectionTimetableCard payload={payload} />
        ) : loading ? (
          <StateBlock
            variant="loading"
            title="Checking the train timetable…"
            body="Looking up arrival and departure windows."
          />
        ) : !invitation && !validationError ? (
          <StateBlock variant="error" title="Cannot confirm connection" body={verdictReason} />
        ) : null}
      </div>
    </main>
  );
}
