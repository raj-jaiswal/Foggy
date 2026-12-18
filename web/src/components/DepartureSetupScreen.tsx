'use client';

import type { DepartureWatch, StorageMode, WakePlan } from '@foggy/types';
import Link from 'next/link';
import { type FormEvent, useRef, useState } from 'react';
import { emptyCoords, RouteFields, type RouteForm, routeLabel, routeRequest } from '@/components/RouteFields';
import { StateBlock } from '@/components/StateBlock';
import { fetchDeparturePreview, getApiBase } from '@/lib/api';
import { DEPARTURE_WATCH_DEFAULTS } from '@/lib/demoInputs';
import { createWatch, describeWatchError } from '@/lib/watchApi';

const MODES: readonly { id: WakePlan['mode']; label: string }[] = [
  { id: 'two-wheeler', label: 'Two-wheeler' },
  { id: 'car', label: 'Car' },
  { id: 'auto', label: 'Auto' },
];

function parseWholeMinute(raw: string): number | null {
  const trimmed = raw.trim();
  if (!/^\d+$/.test(trimmed)) {
    return null;
  }
  const n = Number(trimmed);
  return Number.isSafeInteger(n) && n >= 0 && n <= 1440 ? n : null;
}

/** Render S8 Departure setup (synthetic demo) wired to POST /watches. */
export function DepartureSetupScreen() {
  const [mode, setMode] = useState<WakePlan['mode']>(DEPARTURE_WATCH_DEFAULTS.mode);
  const [walkInput, setWalkInput] = useState(
    String(DEPARTURE_WATCH_DEFAULTS.parkAndWalkMinutes ?? 5),
  );
  const [bufferInput, setBufferInput] = useState(
    String(DEPARTURE_WATCH_DEFAULTS.bufferMinutes ?? 10),
  );
  const [prepInput, setPrepInput] = useState(
    String(DEPARTURE_WATCH_DEFAULTS.prepMinutes ?? 45),
  );
  const [routing, setRouting] = useState(false);
  const [routeForm, setRouteForm] = useState<RouteForm>({routeSource:'manual',routeMinutes:'26',coords:emptyCoords});
  const [estimate, setEstimate] = useState<number>();
  const [saving, setSaving] = useState(false);
  const [validationError, setValidationError] = useState<string | null>(null);
  const [savedOutcome, setSavedOutcome] = useState<{
    watch: DepartureWatch;
    storageMode: StorageMode;
  } | null>(null);
  const [saveError, setSaveError] = useState<{ message: string; unconfirmed: boolean } | null>(null);
  const saveInFlight = useRef(false);

  const apiBase = getApiBase();

  const clearOutcome = () => {
    setValidationError(null);
    setSavedOutcome(null);
    setSaveError(null);
  };

  const checkRoute = async () => {
    const route = routeRequest(routeForm);
    clearOutcome();
    setEstimate(undefined);
    if (route?.routeSource !== 'osrm') {
      setValidationError('Enter both valid coordinate pairs.');
      return;
    }
    setRouting(true);
    const result = await fetchDeparturePreview({
      ...route, deadline: DEPARTURE_WATCH_DEFAULTS.deadline, bufferMinutes: 0, prepMinutes: 0,
    });
    setRouting(false);
    if (result.ok) setEstimate(result.routeMinutes);
    else setValidationError(result.error.message);
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (saveInFlight.current || saving) {
      return;
    }

    const route = routeRequest(routeForm);
    if (!route || route.routeSource === 'fixture') {
      setValidationError(routeForm.routeSource === 'osrm' ? 'Enter both valid coordinate pairs.' : 'Enter positive whole route minutes.');
      return;
    }
    const parkAndWalkMinutes = parseWholeMinute(walkInput);
    const bufferMinutes = parseWholeMinute(bufferInput);
    const prepMinutes = parseWholeMinute(prepInput);

    if (parkAndWalkMinutes === null || bufferMinutes === null || prepMinutes === null) {
      setValidationError(
        'Enter whole numbers from 0 to 1440 for park/walk, arrival buffer, and prep minutes.',
      );
      setSavedOutcome(null);
      setSaveError(null);
      return;
    }

    if (!apiBase) {
      setSaveError({
        message: 'API base URL is not configured.',
        unconfirmed: false,
      });
      return;
    }

    saveInFlight.current = true;
    setSaving(true);
    setValidationError(null);
    setSavedOutcome(null);
    setSaveError(null);

    let outcome: Awaited<ReturnType<typeof createWatch>>;
    try {
      outcome = await createWatch({
        kind: 'departure',
        ...(route.routeSource === 'osrm' ? route : {routeSource:'manual' as const,routeMinutes:route.routeMinutes}),
        routeId: route.routeSource,
        deadline: DEPARTURE_WATCH_DEFAULTS.deadline,
        mode,
        parkAndWalkMinutes,
        bufferMinutes,
        prepMinutes,
      });
    } finally {
      saveInFlight.current = false;
      setSaving(false);
    }

    if (outcome.response.ok && outcome.response.watch.kind === 'departure') {
      setEstimate(outcome.response.watch.plan.estimateMinutes);
      setSavedOutcome({
        watch: outcome.response.watch,
        storageMode: outcome.response.storageMode,
      });
      return;
    }

    if (outcome.response.ok) {
      setSaveError({
        message: 'Unexpected watch kind returned by the API.',
        unconfirmed: false,
      });
      return;
    }

    if (outcome.response.error.code === 'ROUTE_UNAVAILABLE') {
      setEstimate(undefined);
      setValidationError(outcome.response.error.message);
      return;
    }
    const unconfirmed =
      outcome.status === 503 ||
      outcome.response.error.code === 'NETWORK_ERROR' ||
      outcome.response.error.code === 'STORE_UNAVAILABLE';

    setSaveError({
      message: describeWatchError(
        outcome.status,
        outcome.response.error.code,
        outcome.response.error.message,
        true,
      ),
      unconfirmed,
    });
  };

  return (
    <main className="space-y-6 py-4">
      <header className="space-y-3 border-b border-line pb-4">
        <div className="flex flex-wrap items-center gap-4">
          <Link
            href="/departure/"
            className="inline-flex min-h-11 items-center gap-1 type-body text-ink underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
          >
            <span className="foggy-icon" aria-hidden="true">
              arrow_back
            </span>
            <span>Back to Departure</span>
          </Link>
          <Link
            href="/"
            className="inline-flex min-h-11 items-center px-2 type-body text-ink underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
          >
            Today
          </Link>
        </div>

        <div className="space-y-2">
          <p className="type-label">S8 · Departure setup · Synthetic demo</p>
          <h1 className="type-editorial">Plan a departure wake card.</h1>
          <p className="type-small text-muted">
            Wake and leave times are calculated by the API after saving. Nothing is calculated in
            the browser, and no email or alarm is scheduled.
          </p>
        </div>
      </header>

      <div className="grid grid-cols-1 gap-8 lg:grid-cols-12">
        <section aria-label="Departure setup inputs" className="space-y-5 lg:col-span-7">
          <div className="space-y-1 border-t border-b border-line py-3">
            <p className="type-label">Deadline &middot; next 09:00 IST</p>
            <p className="type-small text-muted">
              The 26-minute manual value is an editable example. The API applies travel mode and synthetic fog
              to the selected driving time. Saved cards use demo weather only.
            </p>
          </div>

          <form onSubmit={handleSubmit} noValidate>
            <fieldset disabled={saving || routing} className="min-w-0 space-y-5">
            <RouteFields value={routeForm} estimate={estimate} onChange={next => {
              setRouteForm(next);
              setEstimate(undefined);
              clearOutcome();
            }} />
            {routeForm.routeSource === 'osrm' && (
              <div className="space-y-2">
                <button type="button" onClick={checkRoute} className="type-body min-h-11 underline underline-offset-4">
                  {routing ? 'Getting driving time...' : 'Get OSRM estimate'}
                </button>
                <p className="type-small">Saving includes these coordinates in your device's watch.</p>
              </div>
            )}
            <fieldset className="space-y-2 border-0 p-0">
              <legend className="type-label">Travel mode</legend>
              <div className="grid grid-cols-3 gap-2">
                {MODES.map((item) => {
                  const selected = mode === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      aria-pressed={selected}
                      onClick={() => {
                        setMode(item.id);
                        clearOutcome();
                      }}
                      className={`inline-flex min-h-11 items-center justify-center rounded-[var(--radius-sm)] border px-3 type-small font-medium focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent ${
                        selected
                          ? 'border-ink bg-accent-tint text-ink'
                          : 'border-line bg-surface text-text'
                      }`}
                    >
                      {item.label}
                    </button>
                  );
                })}
              </div>
            </fieldset>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
              <label className="block space-y-1">
                <span className="type-label block">Park &amp; walk (min)</span>
                <input
                  type="number"
                  inputMode="numeric"
                  min={0}
                  max={1440}
                  step={1}
                  value={walkInput}
                  onChange={(e) => {
                    setWalkInput(e.target.value);
                    clearOutcome();
                  }}
                  className="min-h-11 w-full rounded-[var(--radius-sm)] border border-line bg-surface px-3 type-data text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                />
              </label>

              <label className="block space-y-1">
                <span className="type-label block">Buffer (min)</span>
                <input
                  type="number"
                  inputMode="numeric"
                  min={0}
                  max={1440}
                  step={1}
                  value={bufferInput}
                  onChange={(e) => {
                    setBufferInput(e.target.value);
                    clearOutcome();
                  }}
                  className="min-h-11 w-full rounded-[var(--radius-sm)] border border-line bg-surface px-3 type-data text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                />
              </label>

              <label className="block space-y-1">
                <span className="type-label block">Prep (min)</span>
                <input
                  type="number"
                  inputMode="numeric"
                  min={0}
                  max={1440}
                  step={1}
                  value={prepInput}
                  onChange={(e) => {
                    setPrepInput(e.target.value);
                    clearOutcome();
                  }}
                  className="min-h-11 w-full rounded-[var(--radius-sm)] border border-line bg-surface px-3 type-data text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                />
              </label>
            </div>

            {validationError ? (
              <StateBlock variant="error" title="Check departure inputs." body={validationError} />
            ) : null}

            <button
              type="submit"
              disabled={saving}
              aria-busy={saving}
              className="inline-flex min-h-12 w-full items-center justify-center rounded-[var(--radius-card)] bg-accent px-6 type-body font-semibold text-white disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
            >
              {saving ? 'Saving departure watch…' : 'Save departure watch'}
            </button>
            </fieldset>
          </form>
        </section>

        <section aria-label="Save status" className="space-y-4 lg:col-span-5">
          <h2 className="type-label">Result</h2>

          {!apiBase ? (
            <StateBlock
              variant="error"
              title="Saving unavailable."
              body="API base URL is not configured."
            />
          ) : savedOutcome ? (
            <div className="space-y-3 rounded-[var(--radius-card)] border border-line bg-surface p-4">
              <p className="type-label text-safe">Saved to this device</p>
              <p className="type-small text-text">
                Route source: {routeLabel(savedOutcome.watch.plan.routeSource)} &middot; {savedOutcome.watch.plan.estimateMinutes} min before adjustments.
              </p>
              {savedOutcome.storageMode === 'memory' ? (
                <p className="type-small text-muted">
                  Local memory: saved watches disappear when the API restarts.
                </p>
              ) : null}
              <div className="flex flex-wrap items-center gap-4 pt-1">
                <Link
                  href={`/watch/wake/?id=${encodeURIComponent(savedOutcome.watch.id)}`}
                  className="inline-flex min-h-11 items-center type-body font-medium text-ink underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                >
                  Open wake card
                </Link>
                <Link
                  href="/#saved-watches"
                  className="inline-flex min-h-11 items-center type-body text-ink underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                >
                  Saved watches on Today
                </Link>
              </div>
            </div>
          ) : saveError ? (
            <StateBlock
              variant="error"
              title="Could not save departure watch."
              body={saveError.message}
              action={
                saveError.unconfirmed
                  ? { label: 'Check Saved watches', href: '/#saved-watches' }
                  : undefined
              }
            />
          ) : (
            <StateBlock
              variant="empty"
              title="Calculation appears after saving."
              body="Choose your mode and allowances, then save to compute and open the wake card."
            />
          )}
        </section>
      </div>
    </main>
  );
}
