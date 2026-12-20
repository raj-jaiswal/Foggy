'use client';

import { Icon } from '@/components/Icon';
import type { SettingsResponse, DepartureWatch, StorageMode, WakePlan } from '@foggy/types';
import Link from 'next/link';
import { type FormEvent, useCallback, useEffect, useRef, useState } from 'react';
import { DepartureSavePanel } from '@/components/DepartureSavePanel';
import { buildIstDeadline, DepartureDeadlineFields } from '@/components/DepartureDeadlineFields';
import { driving, emptyCoords, RouteFields, type RouteForm, routeRequest } from '@/components/RouteFields';
import { StateBlock } from '@/components/StateBlock';
import { FrostCard } from '@/components/winter/FrostCard';
import { PixelMug } from '@/components/winter/PixelDoodles';
import {
  btnPrimaryClass,
  btnSecondaryClass,
  pillToggleClass,
  winterInputClass,
} from '@/components/winter/PlayfulControls';
import { pageContainerClass, WinterHeroShell } from '@/components/winter/WinterHeroShell';
import { fetchDeparturePreview, getApiBase } from '@/lib/api';
import { parsePlace, type Place } from '@/lib/place';
import { initialRoute, manualFallback, watchRoute } from '@/lib/departureForm';
import { DEPARTURE_WATCH_DEFAULTS } from '@/lib/demoInputs';
import { fetchWatchJson, createWatch, describeWatchError } from '@/lib/watchApi';

const MODES: readonly { id: WakePlan['mode']; label: string }[] = [
  { id: 'two-wheeler', label: 'Two-wheeler' },
  { id: 'car', label: 'Car' },
  { id: 'auto', label: 'Auto' },
];
function parseWholeMinute(raw: string): number | null {
  const trimmed = raw.trim();
  if (!/^\d+$/.test(trimmed)) return null;
  const n = Number(trimmed);
  return Number.isSafeInteger(n) && n >= 0 && n <= 1440 ? n : null;
}
/** Render Departure setup (sample demo) wired to POST /watches. */
export function DepartureSetupScreen() {
  const [mode, setMode] = useState<WakePlan['mode']>(DEPARTURE_WATCH_DEFAULTS.mode);
  const [tripLabel, setTripLabel] = useState('');
  const [deadlineDate, setDeadlineDate] = useState(() => DEPARTURE_WATCH_DEFAULTS.deadline.slice(0, 10));
  const [deadlineTime, setDeadlineTime] = useState(() => DEPARTURE_WATCH_DEFAULTS.deadline.slice(11, 16));
  const [walkInput, setWalkInput] = useState(String(DEPARTURE_WATCH_DEFAULTS.parkAndWalkMinutes ?? 5));
  const [bufferInput, setBufferInput] = useState(String(DEPARTURE_WATCH_DEFAULTS.bufferMinutes ?? 10));
  const [prepOverride, setPrepInput] = useState<string>();
  const [defaultPrep, setDefaultPrep] = useState(DEPARTURE_WATCH_DEFAULTS.prepMinutes ?? 45);
  const [destination, setDestination] = useState<Place | null>();
  const prepInput = prepOverride ?? String(defaultPrep);
  const [routing, setRouting] = useState(false);
  const [routeForm, setRouteForm] = useState<RouteForm>({ routeSource: 'manual', routeMinutes: '26', coords: emptyCoords });
  const [estimate, setEstimate] = useState<number>();
  const [saving, setSaving] = useState(false);
  const [validationError, setValidationError] = useState<string | null>(null);
  const [savedOutcome, setSavedOutcome] = useState<{ watch: DepartureWatch; storageMode: StorageMode } | null>(null);
  const [saveError, setSaveError] = useState<{ message: string; unconfirmed: boolean } | null>(null);
  const saveInFlight = useRef(false);
  const apiBase = getApiBase();
  const clearOutcome = useCallback(() => {
    setValidationError(null); setSavedOutcome(null); setSaveError(null);
  }, []);
  const checkRoute = useCallback(async (form: RouteForm, signal?: AbortSignal) => {
    const route = routeRequest(form);
    clearOutcome(); setEstimate(undefined);
    if (!route || !('originLat' in route)) { setValidationError('Enter both valid coordinate pairs.'); return; }
    setRouting(true);
    const result = await fetchDeparturePreview({ ...route, deadline: DEPARTURE_WATCH_DEFAULTS.deadline, bufferMinutes: 0, prepMinutes: 0 }, signal);
    if (signal?.aborted) return;
    setRouting(false);
    if (result.ok) { setEstimate(result.routeMinutes); return result.routeMinutes; }
    if (route.routeSource === 'mappls' && result.error.code === 'ROUTE_UNAVAILABLE') setRouteForm(manualFallback);
    setValidationError(result.error.message);
  }, [clearOutcome]);
  useEffect(() => {
    const controller = new AbortController();
    const initial = initialRoute(window.location.search);
    setRouteForm(initial);
    if (initial.routeSource === 'mappls' && routeRequest(initial)) void checkRoute(initial, controller.signal);
    fetchWatchJson<SettingsResponse>('/settings', { method: 'GET', signal: controller.signal }).then(({ response }) => {
      if (controller.signal.aborted) return;
      if (response.ok) setDefaultPrep(response.settings.defaultPrepMinutes);
      setDestination(response.ok && response.dataMode === 'live' ? parsePlace(window.location.search) : null);
    });
    return () => controller.abort();
  }, [checkRoute]);

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (saveInFlight.current || saving || routing) return;
    let minutes = estimate;
    if (routeForm.routeSource === 'mappls' && minutes === undefined) {
      minutes = await checkRoute(routeForm);
      if (minutes === undefined) return;
    }
    if (saveInFlight.current) return;
    const route = watchRoute(routeForm, minutes, destination);
    if (!route) {
      setValidationError(driving(routeForm.routeSource) && !routeRequest(routeForm) ? 'Enter both valid coordinate pairs.' : 'Enter a whole route time from 1 to 1440 minutes.');
      return;
    }
    const parkAndWalkMinutes = parseWholeMinute(walkInput);
    const bufferMinutes = parseWholeMinute(bufferInput);
    const prepMinutes = parseWholeMinute(prepInput);

    if (parkAndWalkMinutes === null || bufferMinutes === null || prepMinutes === null) {
      setValidationError('Enter whole numbers from 0 to 1440 for park/walk, arrival buffer, and prep minutes.');
      setSavedOutcome(null);
      setSaveError(null);
      return;
    }

    if (!apiBase) {
      setSaveError({ message: 'Connect to the Foggy server to save wake cards.', unconfirmed: false });
      return;
    }

    saveInFlight.current = true;
    setSaving(true);
    clearOutcome();
    const deadline = buildIstDeadline(deadlineDate, deadlineTime);
    if (!deadline) {
      saveInFlight.current = false;
      setSaving(false);
      setValidationError('Enter a valid arrival date and time in IST.');
      return;
    }

    let outcome: Awaited<ReturnType<typeof createWatch>>;
    try {
      const trimmedLabel = tripLabel.trim();
      outcome = await createWatch({
        kind: 'departure',
        ...route,
        ...(trimmedLabel ? { label: trimmedLabel } : {}),
        deadline,
        mode,
        parkAndWalkMinutes,
        bufferMinutes,
        ...(prepOverride === undefined ? {} : { prepMinutes }),
      });
    } finally {
      saveInFlight.current = false;
      setSaving(false);
    }

    if (outcome.response.ok && outcome.response.watch.kind === 'departure') {
      setEstimate(outcome.response.watch.plan.estimateMinutes);
      setSavedOutcome({ watch: outcome.response.watch, storageMode: outcome.response.storageMode });
      return;
    }

    if (outcome.response.ok) {
      setSaveError({ message: 'Unexpected response from the server.', unconfirmed: false });
      return;
    }

    if (outcome.response.error.code === 'ROUTE_UNAVAILABLE') {
      setEstimate(undefined);
      if (route.routeSource === 'mappls') setRouteForm(manualFallback);
      setValidationError(outcome.response.error.message);
      return;
    }
    const unconfirmed =
      outcome.status === 503 ||
      outcome.response.error.code === 'NETWORK_ERROR' ||
      outcome.response.error.code === 'STORE_UNAVAILABLE';

    setSaveError({
      message: describeWatchError(outcome.status, outcome.response.error.code, outcome.response.error.message, true),
      unconfirmed,
    });
  };

  return (
    <main className="w-full">
      <WinterHeroShell variant="compact" className="space-y-5">
        <div className="flex flex-wrap items-center gap-3">
          <Link href="/departure/" className={btnSecondaryClass}>
            <Icon name="back" />
            <span>Back to Departure</span>
          </Link>
          <Link href="/" className={btnSecondaryClass}>Today</Link>
        </div>

        <div className="flex items-start justify-between gap-6">
          <div className="space-y-2">
            <p className="type-label text-ember-ink">Morning wake card</p>
            <h1 className="type-editorial">Plan a departure wake card</h1>
            <p className="type-body max-w-2xl text-ink/80">
              Foggy re-checks your watch every ten minutes and saves the latest wake time for you.
            </p>
          </div>
          <PixelMug className="hidden h-14 w-14 shrink-0 sm:block" />
        </div>
      </WinterHeroShell>

      <div className={`${pageContainerClass} py-10`}>
        <div className="grid grid-cols-1 items-start gap-8 lg:grid-cols-12 lg:gap-10">
          <FrostCard className="space-y-6 lg:col-span-7">
            <section aria-label="Departure setup inputs" className="space-y-5">
              <DepartureDeadlineFields
                label={tripLabel}
                date={deadlineDate}
                time={deadlineTime}
                onLabelChange={(v) => { setTripLabel(v); clearOutcome(); }}
                onDateChange={(v) => { setDeadlineDate(v); clearOutcome(); }}
                onTimeChange={(v) => { setDeadlineTime(v); clearOutcome(); }}
                hint={destination
                  ? `Manual travel time uses the forecast for ${destination.label}. For a different destination, select Mappls or OSRM and enter both locations.`
                  : 'Defaults to the next 09:00 IST. Adjust date, time or add a label before saving.'}
              />

              <form onSubmit={handleSubmit} noValidate>
                <fieldset disabled={saving || routing || destination === undefined} className="min-w-0 space-y-5">
                  <RouteFields
                    value={routeForm}
                    estimate={estimate}
                    onChange={(next) => {
                      setRouteForm(next);
                      setEstimate(undefined);
                      clearOutcome();
                    }}
                  />
                  {driving(routeForm.routeSource) && (
                    <div className="space-y-2">
                      <button type="button" onClick={() => checkRoute(routeForm)} className={btnSecondaryClass}>
                        {routing ? 'Checking driving time…' : `Get ${routeForm.routeSource === 'mappls' ? 'Mappls' : 'OSRM'} driving estimate`}
                      </button>
                      <p className="type-small text-muted">Saving includes these coordinates in your device&apos;s watch.</p>
                    </div>
                  )}

                  <fieldset className="space-y-2.5 border-0 p-0">
                    <legend className="type-label text-ink">How are you travelling?</legend>
                    <div className="grid grid-cols-3 gap-3">
                      {MODES.map((item) => (
                        <button
                          key={item.id}
                          type="button"
                          aria-pressed={mode === item.id}
                          onClick={() => {
                            setMode(item.id);
                            clearOutcome();
                          }}
                          className={pillToggleClass(mode === item.id)}
                        >
                          {item.label}
                        </button>
                      ))}
                    </div>
                  </fieldset>

                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                    {[
                      ['Park & walk (min)', walkInput, setWalkInput],
                      ['Buffer (min)', bufferInput, setBufferInput],
                      ['Getting ready (min)', prepInput, setPrepInput],
                    ].map(([label, val, setter]) => (
                      <label key={label as string} className="block space-y-1.5">
                        <span className="type-label block">{label as string}</span>
                        <input
                          type="number"
                          inputMode="numeric"
                          min={0}
                          max={1440}
                          step={1}
                          value={val as string}
                          onChange={(e) => {
                            (setter as (v: string) => void)(e.target.value);
                            clearOutcome();
                          }}
                          className={winterInputClass}
                        />
                      </label>
                    ))}
                  </div>

                  {validationError ? (
                    <StateBlock variant="error" title="Please check your inputs" body={validationError} />
                  ) : null}

                  <button type="submit" disabled={saving} aria-busy={saving} className={`${btnPrimaryClass} w-full`}>
                    {saving ? 'Saving watch…' : 'Save departure watch'}
                  </button>
                </fieldset>
              </form>
            </section>
          </FrostCard>

          <DepartureSavePanel apiBase={apiBase} savedOutcome={savedOutcome} saveError={saveError} />
        </div>
      </div>
    </main>
  );
}
