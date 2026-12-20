'use client';

import { Icon } from '@/components/Icon';
import type { ClearWatchesResponse, DeviceSettings, SettingsResponse } from '@foggy/types';
import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { FrostCard } from '@/components/winter/FrostCard';
import { Skeleton } from '@/components/Skeleton';
import { PixelFogMascot } from '@/components/winter/PixelDoodles';
import {
  btnDangerClass,
  btnPrimaryClass,
  btnSecondaryClass,
  pillToggleClass,
  winterInputClass,
} from '@/components/winter/PlayfulControls';
import { pageContainerClass, WinterHeroShell } from '@/components/winter/WinterHeroShell';
import { demoMode } from '@/lib/demoMode';
import { parsePlace, placeQuery } from '@/lib/place';
import { fetchWatchJson } from '@/lib/watchApi';

const watches = (n: number) => `${n} saved ${n === 1 ? 'watch' : 'watches'}`;

function draft(settings: DeviceSettings) {
  return {
    ...settings,
    alertThresholdMeters: String(settings.alertThresholdMeters),
    defaultPrepMinutes: String(settings.defaultPrepMinutes),
  };
}

export default function SettingsPage() {
  const [values, setValues] = useState<ReturnType<typeof draft> | null>(null);
  const [home, setHome] = useState('/');
  const [count, setCount] = useState(0);
  const [memory, setMemory] = useState(false);
  const [busy, setBusy] = useState(true);
  const [confirming, setConfirming] = useState(false);
  const [useDemo, setUseDemo] = useState(true);
  const [message, setMessage] = useState('');
  const [clearMessage, setClearMessage] = useState('');

  const selectFlowMode = (demo: boolean) => {
    setUseDemo(demo);
    try { localStorage.setItem('foggy-demo', demo ? '1' : '0'); } catch { /* ignore */ }
    setMessage(demo ? 'Connection flow set to Demo mode (recorded data).' : 'Connection flow set to Live mode (RailRadar).');
  };

  const apply = useCallback((result: SettingsResponse, success: string) => {
    setBusy(false);
    if (!result.ok) {
      setMessage(result.error.message);
      return;
    }
    setValues(draft(result.settings));
    setCount(result.watchCount);
    setMemory(result.storageMode === 'memory');
    setMessage(success);
  }, []);

  useEffect(() => {
    if (window.location.search) setHome(`/?${placeQuery(parsePlace(window.location.search))}`);
    setUseDemo(demoMode());
    const controller = new AbortController();
    fetchWatchJson<SettingsResponse>('/settings', { method: 'GET', signal: controller.signal }).then(
      ({ response }) => {
        if (!controller.signal.aborted) apply(response, '');
      },
    );
    return () => controller.abort();
  }, [apply]);

  async function update(method: 'PUT' | 'DELETE') {
    if (!values || busy) return;
    const threshold = Number(values.alertThresholdMeters);
    const prep = Number(values.defaultPrepMinutes);
    if (method === 'PUT') {
      if (!Number.isInteger(threshold) || threshold < 100 || threshold > 5000) {
        return setMessage('Alert threshold must be a whole number from 100 to 5000 metres.');
      }
      if (!values.quietHoursStart) return setMessage('Enter a quiet hours start time in IST.');
      if (!values.quietHoursEnd) return setMessage('Enter a quiet hours end time in IST.');
      if (!values.defaultPrepMinutes || !Number.isInteger(prep) || prep < 0 || prep > 180) {
        return setMessage('Default prep minutes must be a whole number from 0 to 180.');
      }
    }
    setBusy(true);
    setMessage('');
    setClearMessage('');
    const settings: DeviceSettings = {
      ...values,
      alertThresholdMeters: threshold,
      defaultPrepMinutes: prep,
    };
    const { response } = await fetchWatchJson<SettingsResponse>('/settings', {
      method,
      body: method === 'PUT' ? JSON.stringify(settings) : undefined,
    });
    apply(response, method === 'PUT' ? 'Your preferences are saved.' : 'Settings reset to defaults.');
  }

  async function clear() {
    if (busy || !confirming) return;
    setBusy(true);
    setMessage('');
    const { response } = await fetchWatchJson<ClearWatchesResponse>(`/watches?expectedCount=${count}`, {
      method: 'DELETE',
    });
    setConfirming(false);
    if (response.ok) {
      setCount(0);
      setClearMessage(`Removed ${watches(response.removed)} from this device.`);
    } else {
      setClearMessage(response.error.message);
      const latest = await fetchWatchJson<SettingsResponse>('/settings', { method: 'GET' });
      if (latest.response.ok) setCount(latest.response.watchCount);
    }
    setBusy(false);
  }

  return (
    <main className="w-full">
      <WinterHeroShell variant="compact" className="space-y-4">
        <Link href={home} className={btnSecondaryClass}>
          <Icon name="back" />
          <span>Back to Today</span>
        </Link>
        <div className="flex items-start justify-between gap-6">
          <div className="space-y-2">
            <h1 className="type-h1">Your preferences</h1>
            <p className="type-body max-w-2xl text-ink/85">
              Foggy re-checks saved watches every ten minutes and saves the latest verdict or wake time for you.
            </p>
            {memory && (
              <p className="type-small text-muted">
                Temporary memory is active, so saved watches clear if the local server restarts.
              </p>
            )}
          </div>
          <PixelFogMascot className="hidden h-12 w-12 shrink-0 sm:block" />
        </div>
      </WinterHeroShell>

      <div className={`${pageContainerClass} py-10`}>
        <div className="grid grid-cols-1 items-start gap-8 lg:grid-cols-12">
          <div className="space-y-4 lg:col-span-7">
            {!values && busy && <Skeleton />}

            {values && (
              <FrostCard>
                <form
                  noValidate
                  onSubmit={(event) => {
                    event.preventDefault();
                    update('PUT');
                  }}
                  onChange={() => {
                    setMessage('');
                    setClearMessage('');
                  }}
                >
                  <fieldset disabled={busy || confirming} className="min-w-0 divide-y divide-line">
                    <label className="type-h3 block space-y-1.5 pb-5">
                      <span>
                        Fog visibility threshold <span className="type-small text-muted">(metres)</span>
                      </span>
                      <input
                        className={winterInputClass}
                        type="number"
                        inputMode="numeric"
                        min={100}
                        max={5000}
                        step={1}
                        value={values.alertThresholdMeters}
                        onChange={(e) => setValues({ ...values, alertThresholdMeters: e.target.value })}
                      />
                      <span className="type-small block text-muted">Wake cards apply extra travel time below this visibility. Choose 100 to 5,000 metres.</span>
                    </label>

                    <div className="py-5">
                      <fieldset className="min-w-0 border-0 p-0">
                        <legend className="type-h3">
                          Quiet hours <span className="type-small text-muted">(IST)</span>
                        </legend>
                        <p className="type-small text-muted">Checks continue during quiet hours. Set both times to the same value to turn quiet hours off.</p>
                        <div className="mt-3 grid grid-cols-2 gap-4">
                          <label className="type-small min-w-0 space-y-1.5">
                            <span className="type-label block">Start</span>
                            <input
                              type="time"
                              className={winterInputClass}
                              value={values.quietHoursStart}
                              onChange={(e) => setValues({ ...values, quietHoursStart: e.target.value })}
                            />
                          </label>
                          <label className="type-small min-w-0 space-y-1.5">
                            <span className="type-label block">End</span>
                            <input
                              type="time"
                              className={winterInputClass}
                              value={values.quietHoursEnd}
                              onChange={(e) => setValues({ ...values, quietHoursEnd: e.target.value })}
                            />
                          </label>
                        </div>
                      </fieldset>
                    </div>

                    <label className="type-h3 block space-y-1.5 py-5">
                      <span>Default morning prep time (minutes)</span>
                      <input
                        className={winterInputClass}
                        type="number"
                        inputMode="numeric"
                        min={0}
                        max={180}
                        step={1}
                        value={values.defaultPrepMinutes}
                        onChange={(e) => setValues({ ...values, defaultPrepMinutes: e.target.value })}
                      />
                      <span className="type-small block text-muted">Between 0 and 180 minutes</span>
                    </label>

                    <div className="flex flex-wrap gap-3 pt-5">
                      <button type="submit" className={`${btnPrimaryClass} grow`}>Save changes</button>
                      <button type="button" className={btnSecondaryClass} onClick={() => update('DELETE')}>
                        Reset defaults
                      </button>
                    </div>
                  </fieldset>
                </form>
              </FrostCard>
            )}

            {message && <p role="status" className="type-small font-medium text-ink">{message}</p>}
          </div>

          <div className="space-y-4 lg:col-span-5">
            {values && (
              <FrostCard className="space-y-3">
                <h2 className="type-h2">Connection flow mode</h2>
                <p className="type-small text-muted">Choose recorded demo data or live RailRadar checks on this browser.</p>
                <div className="grid grid-cols-2 gap-3">
                  <button type="button" aria-pressed={useDemo} onClick={() => selectFlowMode(true)} className={pillToggleClass(useDemo)}>Demo</button>
                  <button type="button" aria-pressed={!useDemo} onClick={() => selectFlowMode(false)} className={pillToggleClass(!useDemo)}>Live</button>
                </div>
              </FrostCard>
            )}
            {values && (
              <FrostCard tone={confirming ? 'blocked' : 'ice'} className="space-y-4">
                <section aria-label="Saved watches" className="space-y-3">
                  <h2 className="type-h2">Saved watches</h2>
                  {confirming ? (
                    <>
                      <p className="type-body">
                        Remove {watches(count)} from this device? This can&apos;t be undone, though your settings will stay.
                      </p>
                      <div className="flex flex-wrap gap-3">
                        <button type="button" disabled={busy} className={btnDangerClass} onClick={clear}>
                          Remove {count}
                        </button>
                        <button
                          type="button"
                          disabled={busy}
                          className={btnSecondaryClass}
                          onClick={() => setConfirming(false)}
                        >
                          Cancel
                        </button>
                      </div>
                    </>
                  ) : (
                    <>
                      <p className="type-small text-muted">You currently have {watches(count)} on this device.</p>
                      <button
                        type="button"
                        disabled={busy || !count}
                        className={btnDangerClass}
                        onClick={() => {
                          setConfirming(true);
                          setClearMessage('');
                        }}
                      >
                        Clear saved watches
                      </button>
                    </>
                  )}
                  {clearMessage && <p role="status" className="type-small">{clearMessage}</p>}
                </section>
              </FrostCard>
            )}
          </div>
        </div>
      </div>
    </main>
  );
}
