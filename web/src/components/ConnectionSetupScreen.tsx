'use client';

import { Icon } from '@/components/Icon';
import type { ApiResult, ConnectionEvaluation, ConnectionWatch, StorageMode } from '@foggy/types';
import Link from 'next/link';
import { useEffect, useMemo, useRef, useState } from 'react';
import { ConnectionSetupPanel } from '@/components/ConnectionSetupPanel';
import { StateBlock } from '@/components/StateBlock';
import { FrostCard } from '@/components/winter/FrostCard';
import { PixelTrain } from '@/components/winter/PixelDoodles';
import {
  btnSecondaryClass,
  pillToggleClass,
  winterInputClass,
} from '@/components/winter/PlayfulControls';
import { pageContainerClass, WinterHeroShell } from '@/components/winter/WinterHeroShell';
import { evaluateConnection, getApiBase } from '@/lib/api';
import { connectionRequest, INITIAL_CONNECTION_FORM } from '@/lib/connectionForm';
import { CONNECTION_EVALUATION_DEFAULTS } from '@/lib/demoInputs';
import { createWatch, describeWatchError } from '@/lib/watchApi';

type FixtureCase = 'safe' | 'tight' | 'blocked';

const CASES: readonly { id: FixtureCase; label: string; detail: string }[] = [
  { id: 'safe', label: 'Safe', detail: '5,000 m visibility' },
  { id: 'tight', label: 'Tight', detail: '600 m fog' },
  { id: 'blocked', label: 'Blocked', detail: '40 m very dense fog' },
];

export function ConnectionSetupScreen() {
  const [fixtureCase, setFixtureCase] = useState<FixtureCase>(
    CONNECTION_EVALUATION_DEFAULTS.fixtureCase ?? 'safe',
  );
  const [form, setForm] = useState(INITIAL_CONNECTION_FORM);
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<ApiResult<ConnectionEvaluation> | null>(null);
  const saveInFlight = useRef(false);
  const [saving, setSaving] = useState(false);
  const [savedOutcome, setSavedOutcome] = useState<{
    watch: ConnectionWatch;
    storageMode: StorageMode;
  } | null>(null);
  const [saveError, setSaveError] = useState<{ message: string; unconfirmed: boolean } | null>(null);
  const seqRef = useRef(0);
  const abortRef = useRef<AbortController | null>(null);

  const apiBase = getApiBase();
  const request = useMemo(() => {
    const input = connectionRequest(form);
    return input && { ...input, fixtureCase };
  }, [form, fixtureCase]);
  const inputValid = request !== null;

  useEffect(() => {
    setSavedOutcome(null);
    setSaveError(null);
    if (!apiBase || !request) {
      abortRef.current?.abort();
      setLoading(false);
      setResult(null);
      return;
    }

    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    const seq = ++seqRef.current;

    setLoading(true);
    setResult(null);

    evaluateConnection(request, controller.signal).then((res) => {
      if (!controller.signal.aborted && seq === seqRef.current) {
        setResult(res);
        setLoading(false);
      }
    });

    return () => controller.abort();
  }, [apiBase, request]);

  const evaluated = !loading && inputValid && result?.ok ? result : null;
  const apiError = !loading && inputValid && result && !result.ok ? result.error : null;
  const canSeeVerdict = Boolean(evaluated?.source === 'synthetic fixture' && evaluated.verdict !== 'unknown');

  const handleSaveWatch = async () => {
    if (saveInFlight.current || !canSeeVerdict || saving || !request) {
      return;
    }
    saveInFlight.current = true;
    setSaving(true);
    setSavedOutcome(null);
    setSaveError(null);

    let outcome: Awaited<ReturnType<typeof createWatch>>;
    try {
      outcome = await createWatch(request);
    } finally {
      saveInFlight.current = false;
      setSaving(false);
    }
    if (outcome.response.ok) {
      if (outcome.response.watch.kind !== 'connection') return;
      setSavedOutcome({ watch: outcome.response.watch, storageMode: outcome.response.storageMode });
      return;
    }

    const unconfirmed =
      outcome.status >= 500 ||
      outcome.response.error.code === 'WATCH_ERROR' ||
      outcome.response.error.code === 'NETWORK_ERROR' ||
      outcome.response.error.code === 'STORE_UNAVAILABLE';
    setSaveError({
      message: describeWatchError(outcome.status, outcome.response.error.code, outcome.response.error.message, true),
      unconfirmed,
    });
  };

  const verdictHref = request ? `/watch/${fixtureCase}/?${new URLSearchParams({
    train1Id: request.train1Id,
    train2Id: request.train2Id,
    serviceDate: request.serviceDate,
    interchange: request.interchange,
    walkMinutes: String(request.walkMinutes),
    boardingBuffer: String(request.boardingBuffer),
  })}` : '';

  return (
    <main className="w-full">
      <WinterHeroShell variant="compact" className="space-y-5">
        <div className="flex flex-wrap items-center gap-3">
          <Link href="/connection/" className={btnSecondaryClass}>
            <Icon name="back" />
            <span>Back to Connection</span>
          </Link>
          <Link href="/" className={btnSecondaryClass}>Today</Link>
        </div>

        <div className="flex items-start justify-between gap-6">
          <div className="space-y-2">
            <p className="type-label text-accent">Train connection · Sample demo</p>
            <h1 className="type-editorial">Set up your connection</h1>
            <p className="type-small text-muted">Unofficial Indian Railways data</p>
            <p className="type-body max-w-2xl text-ink/80">
              Enter your train pair or keep the sample to try each weather scenario. Demo previews use available fixture services.
            </p>
          </div>
          <PixelTrain className="hidden h-14 w-16 shrink-0 sm:block" />
        </div>
      </WinterHeroShell>

      <div className={`${pageContainerClass} py-10`}>
        <div className="grid grid-cols-1 items-start gap-8 lg:grid-cols-12 lg:gap-10">
          <FrostCard className="space-y-6 lg:col-span-7">
            <section aria-label="Fixture setup" className="space-y-6">
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                {([
                  ['train1Id', 'Train 1', 'Incoming train ID'],
                  ['train2Id', 'Train 2', 'Onward train ID'],
                  ['serviceDate', 'Journey date', 'Service date in IST'],
                  ['interchange', 'Interchange', 'Station code, 2 to 5 letters'],
                ] as const).map(([field, label, hint]) => (
                  <label key={field} className="block space-y-1.5">
                    <span className="type-label block">{label}</span>
                    <input
                      name={field}
                      type={field === 'serviceDate' ? 'date' : 'text'}
                      value={form[field]}
                      onChange={(e) => setForm({ ...form, [field]: e.target.value })}
                      className={winterInputClass}
                    />
                    <span className="type-small text-muted">{hint}</span>
                    {field === 'serviceDate' && evaluated?.dataMode === 'fixtures' && (
                      <span className="type-small text-muted">
                        The synthetic DDU services run on 18 Dec 2026 only.
                      </span>
                    )}
                  </label>
                ))}
              </div>

              <fieldset className="space-y-2.5 border-0 p-0">
                <legend className="type-label text-ink">Weather &amp; visibility scenario</legend>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                  {CASES.map((item) => {
                    const selected = fixtureCase === item.id;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        aria-pressed={selected}
                        onClick={() => setFixtureCase(item.id)}
                        className={`${pillToggleClass(selected)} flex-col items-start py-3 text-left`}
                      >
                        <span className="font-semibold">{item.label}</span>
                        <span className={`text-xs font-normal ${selected ? 'text-white/85' : 'text-muted'}`}>
                          {item.detail}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </fieldset>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <label className="block space-y-1.5">
                  <span className="type-label block">Walk between platforms (min)</span>
                  <input
                    type="number"
                    inputMode="numeric"
                    min={0}
                    max={180}
                    step={1}
                    value={form.walkMinutes}
                    onChange={(e) => setForm({ ...form, walkMinutes: e.target.value })}
                    className={winterInputClass}
                  />
                </label>

                <label className="block space-y-1.5">
                  <span className="type-label block">Boarding buffer (min)</span>
                  <input
                    type="number"
                    inputMode="numeric"
                    min={0}
                    max={180}
                    step={1}
                    value={form.boardingBuffer}
                    onChange={(e) => setForm({ ...form, boardingBuffer: e.target.value })}
                    className={winterInputClass}
                  />
                </label>
              </div>

              {!inputValid ? (
                <StateBlock
                  variant="error"
                  title="Check your connection details"
                  body="Use 1 to 10 letters, digits or hyphens per train ID, a valid date, a 2 to 5 letter station code and 0 to 180 whole minutes per allowance."
                />
              ) : null}
            </section>
          </FrostCard>

          <ConnectionSetupPanel
            apiBase={apiBase}
            inputValid={inputValid}
            loading={loading}
            apiError={apiError}
            evaluated={evaluated}
            canSeeVerdict={canSeeVerdict}
            saving={saving}
            verdictHref={verdictHref}
            onSaveWatch={handleSaveWatch}
            savedOutcome={savedOutcome}
            saveError={saveError}
          />
        </div>
      </div>
    </main>
  );
}
