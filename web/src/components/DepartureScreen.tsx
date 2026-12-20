'use client';

import { Icon } from '@/components/Icon';
import type { ApiResult, DeparturePreview } from '@foggy/types';
import Link from 'next/link';
import { type FormEvent, useCallback, useEffect, useState } from 'react';
import { DEPARTURE_SAMPLE_INPUT } from '@/lib/demoInputs';
import { DepartureResultCard } from '@/components/DepartureResultCard';
import { RouteFields, type RouteForm, routeLabel } from '@/components/RouteFields';
import { StateBlock } from '@/components/StateBlock';
import { FrostCard } from '@/components/winter/FrostCard';
import { PixelMug } from '@/components/winter/PixelDoodles';
import {
  btnPrimaryClass,
  btnSecondaryClass,
  winterInputClass,
} from '@/components/winter/PlayfulControls';
import { pageContainerClass, WinterHeroShell } from '@/components/winter/WinterHeroShell';
import { fetchDeparturePreview, fetchHealth, getApiBase } from '@/lib/api';
import {
  type DepartureFormState,
  INITIAL_DEPARTURE_FORM,
  initialRoute,
  manualFallback,
  SAMPLE_DEPARTURE_FORM,
  validateDepartureForm,
} from '@/lib/departureForm';

/** Render the Departure preview form and backend-computed wake/leave result. */
export function DepartureScreen() {
  const [form, setForm] = useState<DepartureFormState>(INITIAL_DEPARTURE_FORM);
  const [loading, setLoading] = useState(false);
  const [validationError, setValidationError] = useState<string | null>(null);
  const [sampleMismatch, setSampleMismatch] = useState(false);
  const [backendMode, setBackendMode] = useState<'live' | 'fixtures' | null>(null);
  const [result, setResult] = useState<ApiResult<DeparturePreview> | null>(null);

  const apiBase = getApiBase();

  const showPreview = useCallback((response: ApiResult<DeparturePreview>, source: RouteForm['routeSource']) => {
    setLoading(false);

    if (!response.ok && source === 'mappls' && response.error.code === 'ROUTE_UNAVAILABLE') {
      setForm(manualFallback);
    }
    if (!response.ok && source === 'fixture' && response.error.code === 'INVALID_DEPARTURE') {
      setSampleMismatch(true);
      setResult(null);
      return;
    }

    setResult(response);
  }, []);

  useEffect(() => {
    const initial = { ...INITIAL_DEPARTURE_FORM, ...initialRoute(window.location.search),
      deadlineDate: DEPARTURE_SAMPLE_INPUT.deadline.slice(0, 10) };
    setForm(initial);
    if (!apiBase) return;
    const controller = new AbortController();
    if (initial.routeSource === 'mappls') {
      const validated = validateDepartureForm(initial);
      if (validated.ok) {
        setLoading(true);
        fetchDeparturePreview(validated.input, controller.signal).then(response => {
          if (!controller.signal.aborted) showPreview(response, initial.routeSource);
        });
      }
    }
    fetchHealth(controller.signal).then((res) => {
      if (!controller.signal.aborted && res.ok) setBackendMode(res.dataMode);
    });
    return () => controller.abort();
  }, [apiBase, showPreview]);

  const updateField = (field: keyof Omit<DepartureFormState, keyof RouteForm>, value: string) => {
    setSampleMismatch(false);
    setResult(null);
    setForm((prev) => ({
      ...prev,
      [field]: value,
      routeSource: prev.routeSource === 'fixture' ? 'manual' : prev.routeSource,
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
    setForm({ ...SAMPLE_DEPARTURE_FORM, deadlineDate: DEPARTURE_SAMPLE_INPUT.deadline.slice(0, 10) });
    setValidationError(null);
    setResult(null);
  };

  const switchToManualEntry = () => {
    setSampleMismatch(false);
    setValidationError(null);
    setResult(null);
    setForm({ ...INITIAL_DEPARTURE_FORM, deadlineDate: DEPARTURE_SAMPLE_INPUT.deadline.slice(0, 10) });
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setValidationError(null);
    setSampleMismatch(false);

    const validated = validateDepartureForm(form);
    if (!validated.ok) {
      setValidationError(validated.error);
      setResult(null);
      return;
    }

    setLoading(true);
    showPreview(await fetchDeparturePreview(validated.input), form.routeSource);
  };

  const preview = result?.ok ? result : null;
  const apiError = result && !result.ok ? result.error : null;
  const errorMessage = validationError ?? apiError?.message ?? null;
  const isLiveMode = backendMode === 'live';

  return (
    <main className="w-full">
      <WinterHeroShell variant="compact" className="space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Link href="/" className={btnSecondaryClass}>
            <Icon name="back" />
            <span>Back to Today</span>
          </Link>
          <Link href="/watch/departure/new/" className={btnSecondaryClass}>
            Save a morning wake card
          </Link>
        </div>

        <div className="flex items-start justify-between gap-6">
          <div className="space-y-2">
            <p className="type-label text-ember-ink">Morning departure planner</p>
            <h1 className="type-editorial">When should you wake up and leave?</h1>
            <p className="type-body max-w-[62ch] text-ink/85">
              Preview any deadline here. The saved wake card example uses the next 09:00 IST deadline only.
            </p>
          </div>
          <PixelMug className="hidden h-14 w-14 shrink-0 sm:block" />
        </div>
      </WinterHeroShell>

      <div className={`${pageContainerClass} py-10`}>
        <div className="grid grid-cols-1 items-start gap-8 lg:grid-cols-12 lg:gap-10">
          <FrostCard className="space-y-5 lg:col-span-6">
            <section aria-label="Departure inputs" className="space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <p className="type-small text-muted">
                  Using <strong className="font-semibold text-ink">{routeLabel(form.routeSource)}</strong>
                </p>
                {!isLiveMode ? (
                  <button type="button" disabled={loading} onClick={handleLoadSample} className={btnSecondaryClass}>
                    Load sample inputs (demo)
                  </button>
                ) : null}
              </div>

              {form.routeSource === 'fixture' && (isLiveMode || sampleMismatch) ? (
                <StateBlock
                  variant="partial"
                  title="Sample inputs only work in demo mode"
                  body="Switch to manual entry or enter both locations for Mappls or OSRM."
                  action={{ label: 'Switch to manual entry', onClick: switchToManualEntry }}
                />
              ) : null}

              <form onSubmit={handleSubmit} noValidate>
                <fieldset disabled={loading} className="min-w-0 space-y-5">
                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <label className="block space-y-1.5">
                      <span className="type-label block">Arrival date (IST)</span>
                      <input
                        type="date"
                        value={form.deadlineDate}
                        onChange={(e) => updateField('deadlineDate', e.target.value)}
                        className={winterInputClass}
                      />
                    </label>

                    <label className="block space-y-1.5">
                      <span className="type-label block">Arrive by (IST, +05:30)</span>
                      <input
                        type="time"
                        value={form.deadlineTime}
                        onChange={(e) => updateField('deadlineTime', e.target.value)}
                        className={winterInputClass}
                      />
                    </label>
                  </div>

                  <RouteFields
                    value={form}
                    estimate={preview?.routeMinutes}
                    onChange={(next) => {
                      setForm((prev) => ({ ...prev, ...next }));
                      setValidationError(null);
                      setSampleMismatch(false);
                      setResult(null);
                    }}
                  />

                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                    {(
                      [
                        ['Walk & parking (min)', 'parkAndWalkMinutes', form.parkAndWalkMinutes],
                        ['Arrival buffer (min)', 'bufferMinutes', form.bufferMinutes],
                        ['Getting ready (min)', 'prepMinutes', form.prepMinutes],
                      ] as const
                    ).map(([label, key, val]) => (
                      <label key={key} className="block space-y-1.5">
                        <span className="type-label block">{label}</span>
                        <input
                          type="number"
                          inputMode="numeric"
                          min={0}
                          step={1}
                          value={val}
                          onChange={(e) => updateField(key, e.target.value)}
                          className={winterInputClass}
                        />
                      </label>
                    ))}
                  </div>

                  <label className="block space-y-1.5">
                    <span className="type-label block">Extra fog cushion (min)</span>
                    <input
                      type="number"
                      inputMode="numeric"
                      min={0}
                      step={1}
                      value={form.fogExtraMinutes}
                      onChange={(e) => updateField('fogExtraMinutes', e.target.value)}
                      className={winterInputClass}
                    />
                    <span className="type-small block text-muted">
                      Optional extra buffer you want to add for slow morning traffic.
                    </span>
                  </label>

                  <button type="submit" disabled={loading} aria-busy={loading} className={`${btnPrimaryClass} w-full`}>
                    {loading ? 'Working it out…' : 'Calculate departure'}
                  </button>
                </fieldset>
              </form>
            </section>
          </FrostCard>

          <section aria-label="Departure result" className="space-y-5 lg:col-span-6">
            <h2 className="type-h3">Your morning schedule</h2>
            {errorMessage ? <StateBlock variant="error" title="Could not calculate departure" body={errorMessage} /> : null}
            {!errorMessage && !preview && !loading ? (
              <StateBlock
                variant="empty"
                title="Fill in your deadline and route time, or try the sample inputs"
                body="We'll compute your leave-by and wake-up times as soon as you hit calculate."
              />
            ) : null}
            {loading ? (
              <StateBlock variant="loading" title="Calculating your schedule…" body="Working out your leave and wake-up times." />
            ) : null}
            {preview ? <DepartureResultCard preview={preview} /> : null}
          </section>
        </div>
      </div>
    </main>
  );
}
