'use client';

import type { ClearWatchesResponse, DeviceSettings, SettingsResponse } from '@foggy/types';
import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { fetchWatchJson } from '@/lib/watchApi';

const field = 'type-data block mt-2 min-w-0 w-full min-h-12 rounded-sm border border-line bg-surface px-3 focus:outline-accent';
const button = 'min-h-12 rounded-sm px-5 font-semibold disabled:opacity-50 focus-visible:outline-accent';
const watches = (n: number) => `${n} saved ${n === 1 ? 'watch' : 'watches'}`;

function draft(settings: DeviceSettings) {
  return { ...settings, alertThresholdMeters: String(settings.alertThresholdMeters),
    defaultPrepMinutes: String(settings.defaultPrepMinutes) };
}

export default function SettingsPage() {
  const [values, setValues] = useState<ReturnType<typeof draft> | null>(null);
  const [count, setCount] = useState(0);
  const [memory, setMemory] = useState(false);
  const [busy, setBusy] = useState(true);
  const [confirming, setConfirming] = useState(false);
  const [message, setMessage] = useState('');
  const [clearMessage, setClearMessage] = useState('');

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
    const controller = new AbortController();
    fetchWatchJson<SettingsResponse>('/settings', { method: 'GET', signal: controller.signal })
      .then(({ response }) => {
        if (!controller.signal.aborted) apply(response, '');
      });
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
    const settings: DeviceSettings = { ...values, alertThresholdMeters: threshold, defaultPrepMinutes: prep };
    const { response } = await fetchWatchJson<SettingsResponse>('/settings', {
      method, body: method === 'PUT' ? JSON.stringify(settings) : undefined,
    });
    apply(response, method === 'PUT' ? 'Settings saved.' : 'Settings reset to defaults.');
  }

  async function clear() {
    if (busy || !confirming) return;
    setBusy(true);
    setMessage('');
    const { response } = await fetchWatchJson<ClearWatchesResponse>(`/watches?expectedCount=${count}`,
      { method: 'DELETE' });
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
    <main className="mx-auto max-w-xl pb-10">
      <Link href="/" className="type-small inline-flex min-h-12 items-center underline underline-offset-4">Back to Today</Link>
      <header className="space-y-2 border-b border-line pb-5">
        <p className="type-label text-accent">This device</p>
        <h1 className="type-h1">Settings</h1>
        <p className="type-body">Foggy sends no alerts, no email and no push in this demo. These settings are stored only.</p>
        {memory && <p className="type-small text-muted">Local memory clears when the API restarts.</p>}
      </header>
      {!values && busy && <p className="py-4">Loading settings...</p>}
      {values && (
        <form noValidate onSubmit={event => { event.preventDefault(); update('PUT'); }}
          onChange={() => { setMessage(''); setClearMessage(''); }}>
          <fieldset disabled={busy || confirming} className="min-w-0 divide-y divide-line">
            <label className="type-h3 block py-4">
              Alert threshold <span className="type-small">(metres)</span>
              <input className={field} type="number" inputMode="numeric" min={100} max={5000} step={1}
                value={values.alertThresholdMeters}
                onChange={e => setValues({ ...values, alertThresholdMeters: e.target.value })} />
              <span className="type-small">100 to 5,000 metres</span>
            </label>
            <div className="py-4">
              <fieldset className="min-w-0">
                <legend className="type-h3">Quiet hours <span className="type-small">(IST)</span></legend>
                <div className="mt-2 grid grid-cols-2 gap-3">
                  <label className="type-small min-w-0">Start
                    <input type="time" className={field} value={values.quietHoursStart}
                      onChange={e => setValues({ ...values, quietHoursStart: e.target.value })} />
                  </label>
                  <label className="type-small min-w-0">End
                    <input type="time" className={field} value={values.quietHoursEnd}
                      onChange={e => setValues({ ...values, quietHoursEnd: e.target.value })} />
                  </label>
                </div>
              </fieldset>
            </div>
            <label className="type-h3 block py-4">Default prep minutes
              <input className={field} type="number" inputMode="numeric" min={0} max={180} step={1}
                value={values.defaultPrepMinutes}
                onChange={e => setValues({ ...values, defaultPrepMinutes: e.target.value })} />
              <span className="type-small">0 to 180 minutes</span>
            </label>
            <div className="flex gap-3 pt-4">
              <button type="submit" className={`${button} grow bg-accent text-white`}>Save</button>
              <button type="button" className={`${button} border border-muted`} onClick={() => update('DELETE')}>Reset</button>
            </div>
          </fieldset>
        </form>
      )}
      <p role="status" className="type-small mt-2">{message}</p>
      {values && (
        <section aria-label="Saved watches" className="mt-6 space-y-3 border-t border-line pt-5">
          <h2 className="type-h2">Saved watches</h2>
          {confirming ? (
            <>
              <p>Remove {watches(count)} from this device? This cannot be undone. Your settings will stay.</p>
              <div className="flex gap-3">
                <button type="button" disabled={busy} className={`${button} bg-blocked text-white`} onClick={clear}>
                  Remove {count}
                </button>
                <button type="button" disabled={busy} className={button} onClick={() => setConfirming(false)}>Cancel</button>
              </div>
            </>
          ) : (
            <>
              <p className="type-small">{watches(count)} on this device.</p>
              <button type="button" disabled={busy || !count}
                className={`${button} border border-blocked text-blocked`}
                onClick={() => { setConfirming(true); setClearMessage(''); }}>Clear saved watches</button>
            </>
          )}
          <p role="status" className="type-small">{clearMessage}</p>
        </section>
      )}
    </main>
  );
}
