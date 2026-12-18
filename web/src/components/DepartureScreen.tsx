'use client';

import type { ApiResult, DepartureInput, DeparturePreview } from '@foggy/types';
import Link from 'next/link';
import { type FormEvent, useEffect, useState } from 'react';
import { StateBlock } from '@/components/StateBlock';
import { fetchDeparturePreview, fetchHealth, getApiBase } from '@/lib/api';
import { DEPARTURE_SAMPLE_INPUT } from '@/lib/demoInputs';
import { formatIstDateTime, formatIstHour } from '@/lib/forecastText';

interface FormState {
  deadlineDate: string;
  deadlineTime: string;
  routeMinutes: string;
  parkAndWalkMinutes: string;
  bufferMinutes: string;
  prepMinutes: string;
  fogExtraMinutes: string;
  routeSource: 'manual' | 'fixture';
}

const INITIAL_FORM: FormState = {
  deadlineDate: '2026-12-18',
  deadlineTime: '09:00',
  routeMinutes: '',
  parkAndWalkMinutes: '0',
  bufferMinutes: '10',
  prepMinutes: '45',
  fogExtraMinutes: '0',
  routeSource: 'manual',
};

const SAMPLE_FORM: FormState = {
  deadlineDate: DEPARTURE_SAMPLE_INPUT.deadline.slice(0, 10),
  deadlineTime: DEPARTURE_SAMPLE_INPUT.deadline.slice(11, 16),
  routeMinutes: String(DEPARTURE_SAMPLE_INPUT.routeMinutes),
  parkAndWalkMinutes: String(DEPARTURE_SAMPLE_INPUT.parkAndWalkMinutes ?? 0),
  bufferMinutes: String(DEPARTURE_SAMPLE_INPUT.bufferMinutes),
  prepMinutes: String(DEPARTURE_SAMPLE_INPUT.prepMinutes),
  fogExtraMinutes: String(DEPARTURE_SAMPLE_INPUT.fogExtraMinutes ?? 0),
  routeSource: 'fixture',
};

function parseWholeMinute(raw: string): number | null {
  if (!/^\d+$/.test(raw.trim())) {
    return null;
  }
  return Number(raw.trim());
}

function crossesMidnight(targetIso: string, deadlineIso: string): boolean {
  return targetIso.slice(0, 10) !== deadlineIso.slice(0, 10);
}

/** Render the Departure preview form and backend-computed wake/leave result. */
export function DepartureScreen() {
  const [form, setForm] = useState<FormState>(INITIAL_FORM);
  const [loading, setLoading] = useState(false);
  const [validationError, setValidationError] = useState<string | null>(null);
  const [sampleMismatch, setSampleMismatch] = useState(false);
  const [backendMode, setBackendMode] = useState<'live' | 'fixtures' | null>(null);
  const [result, setResult] = useState<ApiResult<DeparturePreview> | null>(null);

  const apiBase = getApiBase();

  useEffect(() => {
    if (!apiBase) {
      return;
    }
    const controller = new AbortController();
    fetchHealth(controller.signal).then((res) => {
      if (!controller.signal.aborted && res.ok) {
        setBackendMode(res.dataMode);
      }
    });
    return () => controller.abort();
  }, [apiBase]);

  const updateField = (field: keyof Omit<FormState, 'routeSource'>, value: string) => {
    setSampleMismatch(false);
    setForm((prev) => ({
      ...prev,
      [field]: value,
      routeSource: 'manual',
    }));
  };

  const handleLoadSample = () => {
    if (backendMode === 'live') {
      setSampleMismatch(true);
      setValidationError(null);
      setResult(null);
      return;
    }
    setSampleMismatch(false);
    setForm(SAMPLE_FORM);
    setValidationError(null);
    setResult(null);
  };

  const switchToManualEntry = () => {
    setSampleMismatch(false);
    setValidationError(null);
    setResult(null);
    setForm(INITIAL_FORM);
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setValidationError(null);
    setSampleMismatch(false);

    const routeMinutes = parseWholeMinute(form.routeMinutes);
    const parkAndWalkMinutes = parseWholeMinute(form.parkAndWalkMinutes);
    const bufferMinutes = parseWholeMinute(form.bufferMinutes);
    const prepMinutes = parseWholeMinute(form.prepMinutes);
    const fogExtraMinutes = parseWholeMinute(form.fogExtraMinutes);

    if (
      !form.deadlineDate ||
      !form.deadlineTime ||
      routeMinutes === null ||
      routeMinutes <= 0 ||
      parkAndWalkMinutes === null ||
      bufferMinutes === null ||
      prepMinutes === null ||
      fogExtraMinutes === null
    ) {
      setValidationError(
        'Enter a valid IST date and time, a positive whole-minute route estimate, and non-negative whole minutes for walk, buffer, prep, and fog assumption.',
      );
      setResult(null);
      return;
    }

    const input: DepartureInput = {
      deadline: `${form.deadlineDate}T${form.deadlineTime}:00+05:30`,
      routeMinutes,
      routeSource: form.routeSource,
      parkAndWalkMinutes,
      bufferMinutes,
      prepMinutes,
      fogExtraMinutes,
    };

    setLoading(true);
    const response = await fetchDeparturePreview(input);
    setLoading(false);

    if (!response.ok && form.routeSource === 'fixture' && response.error.code === 'INVALID_DEPARTURE') {
      setSampleMismatch(true);
      setResult(null);
      return;
    }

    setResult(response);
  };

  const preview = result?.ok ? result : null;
  const apiError = result && !result.ok ? result.error : null;
  const errorMessage = validationError ?? apiError?.message ?? null;
  const isLiveMode = backendMode === 'live';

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
            href="/watch/departure/new/"
            className="inline-flex min-h-11 items-center px-2 type-small text-ink underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
          >
            Try S8 departure setup
          </Link>
        </div>

        <div className="space-y-2">
          <p className="type-label">Departure preview</p>
          <h1 className="type-editorial">Calculate leave-by and wake-by times.</h1>
          <p className="type-body max-w-[62ch] text-text">
            Computed by <span className="type-data-small">GET /departure/preview</span> in IST
            (+05:30) from the route estimate and allowances you supply.
          </p>
        </div>
      </header>

      <div className="grid grid-cols-1 gap-8 lg:grid-cols-12">
        <section aria-label="Departure inputs" className="space-y-4 lg:col-span-6">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="type-data-small text-ink">
              Route source:{' '}
              {form.routeSource === 'fixture' ? 'Sample inputs (fixture)' : 'Manual entry'}
            </span>
            {!isLiveMode ? (
              <button
                type="button"
                onClick={handleLoadSample}
                className="inline-flex min-h-11 items-center justify-center rounded-[var(--radius-sm)] border border-line bg-surface px-3 type-small font-medium text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
              >
                Load sample inputs (demo)
              </button>
            ) : null}
          </div>

          {isLiveMode || sampleMismatch ? (
            <StateBlock
              variant="partial"
              title="Demo sample inputs require replay mode."
              body="The API is running in live mode, which rejects fixture provenance. Enter your own route minutes manually to calculate."
              action={
                form.routeSource === 'fixture'
                  ? { label: 'Switch to manual entry', onClick: switchToManualEntry }
                  : undefined
              }
            />
          ) : null}

          <form onSubmit={handleSubmit} noValidate className="space-y-4">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <label className="block space-y-1">
                <span className="type-label block">Deadline date (IST)</span>
                <input
                  type="date"
                  value={form.deadlineDate}
                  onChange={(e) => updateField('deadlineDate', e.target.value)}
                  className="min-h-11 w-full rounded-[var(--radius-sm)] border border-line bg-surface px-3 type-data text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                />
              </label>

              <label className="block space-y-1">
                <span className="type-label block">Deadline time (IST, +05:30)</span>
                <input
                  type="time"
                  value={form.deadlineTime}
                  onChange={(e) => updateField('deadlineTime', e.target.value)}
                  className="min-h-11 w-full rounded-[var(--radius-sm)] border border-line bg-surface px-3 type-data text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                />
              </label>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <label className="block space-y-1">
                <span className="type-label block">Route estimate (min)</span>
                <input
                  type="number"
                  inputMode="numeric"
                  min={1}
                  step={1}
                  placeholder="e.g. 26"
                  value={form.routeMinutes}
                  onChange={(e) => updateField('routeMinutes', e.target.value)}
                  className="min-h-11 w-full rounded-[var(--radius-sm)] border border-line bg-surface px-3 type-data text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                />
              </label>

              <label className="block space-y-1">
                <span className="type-label block">Walk &amp; parking (min)</span>
                <input
                  type="number"
                  inputMode="numeric"
                  min={0}
                  step={1}
                  value={form.parkAndWalkMinutes}
                  onChange={(e) => updateField('parkAndWalkMinutes', e.target.value)}
                  className="min-h-11 w-full rounded-[var(--radius-sm)] border border-line bg-surface px-3 type-data text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                />
              </label>

              <label className="block space-y-1">
                <span className="type-label block">Arrival buffer (min)</span>
                <input
                  type="number"
                  inputMode="numeric"
                  min={0}
                  step={1}
                  value={form.bufferMinutes}
                  onChange={(e) => updateField('bufferMinutes', e.target.value)}
                  className="min-h-11 w-full rounded-[var(--radius-sm)] border border-line bg-surface px-3 type-data text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                />
              </label>

              <label className="block space-y-1">
                <span className="type-label block">Prep time (min)</span>
                <input
                  type="number"
                  inputMode="numeric"
                  min={0}
                  step={1}
                  value={form.prepMinutes}
                  onChange={(e) => updateField('prepMinutes', e.target.value)}
                  className="min-h-11 w-full rounded-[var(--radius-sm)] border border-line bg-surface px-3 type-data text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                />
              </label>
            </div>

            <label className="block space-y-1">
              <span className="type-label block">Fog extra (min, assumption)</span>
              <input
                type="number"
                inputMode="numeric"
                min={0}
                step={1}
                value={form.fogExtraMinutes}
                onChange={(e) => updateField('fogExtraMinutes', e.target.value)}
                className="min-h-11 w-full rounded-[var(--radius-sm)] border border-line bg-surface px-3 type-data text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
              />
              <span className="type-small block text-muted">
                Optional user assumption, independent of visibility forecast.
              </span>
            </label>

            <button
              type="submit"
              disabled={loading}
              aria-busy={loading}
              className="inline-flex min-h-12 w-full items-center justify-center rounded-[var(--radius-card)] bg-accent px-6 type-body font-semibold text-white disabled:opacity-70 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
            >
              {loading ? 'Calculating' : 'Calculate departure'}
            </button>
          </form>
        </section>

        <section aria-label="Departure result" className="space-y-4 lg:col-span-6">
          <h2 className="type-label">Calculated preview</h2>

          {errorMessage ? (
            <StateBlock
              variant="error"
              title="Could not calculate departure preview."
              body={errorMessage}
            />
          ) : null}

          {!errorMessage && !preview && !loading ? (
            <StateBlock
              variant="empty"
              title="Enter your deadline and route estimate, or load sample inputs."
              body="No local estimate is calculated in the browser."
            />
          ) : null}

          {loading ? (
            <StateBlock
              variant="loading"
              title="Requesting departure preview."
              body="Waiting for GET /departure/preview."
            />
          ) : null}

          {preview ? (
            <div className="space-y-4 border-t border-b border-line py-4">
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                <span className="type-data-small text-ink">
                  Mode: {preview.dataMode === 'live' ? 'Live' : 'Recorded replay'}
                </span>
                <span className="type-data-small text-muted">
                  Route source:{' '}
                  {preview.routeSource === 'fixture' ? 'Sample fixture' : preview.routeSource}
                </span>
              </div>

              <div className="grid grid-cols-2 gap-4 border-t border-line pt-4">
                <div>
                  <p className="type-label">Leave by</p>
                  <p className="type-data-display mt-1">{formatIstHour(preview.leaveBy)}</p>
                  <p className="type-data-small mt-1">
                    {crossesMidnight(preview.leaveBy, preview.deadline)
                      ? `Crosses midnight · ${formatIstDateTime(preview.leaveBy)}`
                      : formatIstDateTime(preview.leaveBy)}
                  </p>
                </div>

                <div>
                  <p className="type-label">Wake by</p>
                  <p className="type-data-display mt-1">{formatIstHour(preview.wakeBy)}</p>
                  <p className="type-data-small mt-1">
                    {crossesMidnight(preview.wakeBy, preview.deadline)
                      ? `Crosses midnight · ${formatIstDateTime(preview.wakeBy)}`
                      : formatIstDateTime(preview.wakeBy)}
                  </p>
                </div>
              </div>

              <div className="space-y-1 border-t border-line pt-3">
                <p className="type-label">Arithmetic</p>
                <p className="type-data-small text-ink">{preview.arithmetic[0]}</p>
                <p className="type-data-small text-ink">{preview.arithmetic[1]}</p>
              </div>

              <p className="type-small text-muted">
                Preview only. Foggy does not set an alarm, ring your phone, or send an email.
              </p>
            </div>
          ) : null}
        </section>
      </div>
    </main>
  );
}
