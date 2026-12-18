'use client';

import type { ApiResult, ConnectionEvaluation, ConnectionWatch, StorageMode } from '@foggy/types';
import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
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
import { CONNECTION_EVALUATION_DEFAULTS } from '@/lib/demoInputs';
import { createWatch, describeWatchError } from '@/lib/watchApi';

type FixtureCase = 'safe' | 'tight' | 'blocked';

const CASES: readonly { id: FixtureCase; label: string; detail: string }[] = [
  { id: 'safe', label: 'Safe', detail: '5,000 m visibility' },
  { id: 'tight', label: 'Tight', detail: '600 m fog' },
  { id: 'blocked', label: 'Blocked', detail: '40 m very dense fog' },
];

function parseAllowance(raw: string): number | null {
  const trimmed = raw.trim();
  if (!/^\d+$/.test(trimmed)) return null;
  const n = Number(trimmed);
  return Number.isInteger(n) && n >= 0 && n <= 1440 ? n : null;
}

/** Render Connection setup (sample scenarios) wired to POST /connection/evaluate. */
export function ConnectionSetupScreen() {
  const [fixtureCase, setFixtureCase] = useState<FixtureCase>(
    CONNECTION_EVALUATION_DEFAULTS.fixtureCase ?? 'safe',
  );
  const [walkInput, setWalkInput] = useState(String(CONNECTION_EVALUATION_DEFAULTS.walkMinutes));
  const [bufferInput, setBufferInput] = useState(String(CONNECTION_EVALUATION_DEFAULTS.boardingBuffer));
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
  const walkMinutes = parseAllowance(walkInput);
  const boardingBuffer = parseAllowance(bufferInput);
  const inputValid = walkMinutes !== null && boardingBuffer !== null;

  useEffect(() => {
    setSavedOutcome(null);
    setSaveError(null);
    if (!apiBase || !inputValid) {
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

    evaluateConnection(
      {
        train1Id: CONNECTION_EVALUATION_DEFAULTS.train1Id,
        train2Id: CONNECTION_EVALUATION_DEFAULTS.train2Id,
        serviceDate: CONNECTION_EVALUATION_DEFAULTS.serviceDate,
        interchange: CONNECTION_EVALUATION_DEFAULTS.interchange,
        walkMinutes,
        boardingBuffer,
        fixtureCase,
      },
      controller.signal,
    ).then((res) => {
      if (!controller.signal.aborted && seq === seqRef.current) {
        setResult(res);
        setLoading(false);
      }
    });

    return () => controller.abort();
  }, [apiBase, fixtureCase, walkMinutes, boardingBuffer, inputValid]);

  const evaluated = !loading && inputValid && result?.ok ? result : null;
  const apiError = !loading && inputValid && result && !result.ok ? result.error : null;
  const canSeeVerdict = Boolean(evaluated?.source === 'synthetic fixture' && evaluated.verdict !== 'unknown');

  const handleSaveWatch = async () => {
    if (saveInFlight.current || !canSeeVerdict || saving || walkMinutes === null || boardingBuffer === null) {
      return;
    }
    saveInFlight.current = true;
    setSaving(true);
    setSavedOutcome(null);
    setSaveError(null);

    let outcome: Awaited<ReturnType<typeof createWatch>>;
    try {
      outcome = await createWatch({
        train1Id: CONNECTION_EVALUATION_DEFAULTS.train1Id,
        train2Id: CONNECTION_EVALUATION_DEFAULTS.train2Id,
        serviceDate: CONNECTION_EVALUATION_DEFAULTS.serviceDate,
        interchange: CONNECTION_EVALUATION_DEFAULTS.interchange,
        walkMinutes,
        boardingBuffer,
        fixtureCase,
      });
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

  const verdictHref = `/watch/${fixtureCase}/?serviceDate=${encodeURIComponent(
    CONNECTION_EVALUATION_DEFAULTS.serviceDate,
  )}&walkMinutes=${walkMinutes ?? CONNECTION_EVALUATION_DEFAULTS.walkMinutes}&boardingBuffer=${
    boardingBuffer ?? CONNECTION_EVALUATION_DEFAULTS.boardingBuffer
  }`;

  return (
    <main className="w-full">
      <WinterHeroShell variant="compact" className="space-y-5">
        <div className="flex flex-wrap items-center gap-3">
          <Link href="/connection/" className={btnSecondaryClass}>
            <span className="foggy-icon" aria-hidden="true">arrow_back</span>
            <span>Back to Connection</span>
          </Link>
          <Link href="/" className={btnSecondaryClass}>Today</Link>
        </div>

        <div className="flex items-start justify-between gap-6">
          <div className="space-y-2">
            <p className="type-label text-accent">Train connection · Sample demo</p>
            <h1 className="type-editorial">Set your walking &amp; boarding time</h1>
            <p className="type-body max-w-2xl text-ink/80">
              Try out how safe, tight, or dense-fog transfer conditions look using a sample train pair.
            </p>
          </div>
          <PixelTrain className="hidden h-14 w-16 shrink-0 sm:block" />
        </div>
      </WinterHeroShell>

      <div className={`${pageContainerClass} py-10`}>
        <div className="grid grid-cols-1 items-start gap-8 lg:grid-cols-12 lg:gap-10">
          <FrostCard className="space-y-6 lg:col-span-7">
            <section aria-label="Fixture setup" className="space-y-6">
              <div className="space-y-1.5 rounded-[var(--radius-sm)] border border-line bg-bg/70 p-4">
                <p className="type-label text-accent">Sample trains &amp; interchange</p>
                <p className="type-data text-ink">
                  {CONNECTION_EVALUATION_DEFAULTS.train1Id} (PRYJ → {CONNECTION_EVALUATION_DEFAULTS.interchange})
                  {' · '}
                  {CONNECTION_EVALUATION_DEFAULTS.train2Id} ({CONNECTION_EVALUATION_DEFAULTS.interchange} → PNBE)
                </p>
                <p className="type-small text-muted">
                  Travel date: {CONNECTION_EVALUATION_DEFAULTS.serviceDate} (IST)
                </p>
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
                    max={1440}
                    step={1}
                    value={walkInput}
                    onChange={(e) => setWalkInput(e.target.value)}
                    className={winterInputClass}
                  />
                </label>

                <label className="block space-y-1.5">
                  <span className="type-label block">Boarding buffer (min)</span>
                  <input
                    type="number"
                    inputMode="numeric"
                    min={0}
                    max={1440}
                    step={1}
                    value={bufferInput}
                    onChange={(e) => setBufferInput(e.target.value)}
                    className={winterInputClass}
                  />
                </label>
              </div>

              {!inputValid ? (
                <StateBlock
                  variant="error"
                  title="Invalid minutes"
                  body="Please enter whole numbers between 0 and 1440 for walking and boarding minutes."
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
