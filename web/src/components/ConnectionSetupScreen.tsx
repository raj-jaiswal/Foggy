'use client';

import type { ApiResult, ConnectionEvaluation, ConnectionWatch, StorageMode } from '@foggy/types';
import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { StateBlock } from '@/components/StateBlock';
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
  if (!/^\d+$/.test(trimmed)) {
    return null;
  }
  const n = Number(trimmed);
  return Number.isInteger(n) && n >= 0 && n <= 1440 ? n : null;
}

function articleFor(n: number): string {
  return n === 8 || n === 11 || n === 18 || (n >= 80 && n <= 89) ? 'an' : 'a';
}

function formatTransferPreview(
  marginMinutes: number,
  interchangeCode: string,
  walkMinutes: number,
  boardingBuffer: number,
): string {
  const absMargin = Math.abs(marginMinutes);
  const unit = absMargin === 1 ? 'minute' : 'minutes';
  const status = marginMinutes < 0 ? `${absMargin} ${unit} short` : `${absMargin} ${unit} spare`;
  return `${status} at ${interchangeCode} after ${articleFor(walkMinutes)} ${walkMinutes}-minute walk and ${boardingBuffer}-minute boarding buffer.`;
}

/** Render S4 Connection setup (synthetic demo) wired to POST /connection/evaluate. */
export function ConnectionSetupScreen() {
  const [fixtureCase, setFixtureCase] = useState<FixtureCase>(
    CONNECTION_EVALUATION_DEFAULTS.fixtureCase ?? 'safe',
  );
  const [walkInput, setWalkInput] = useState(
    String(CONNECTION_EVALUATION_DEFAULTS.walkMinutes),
  );
  const [bufferInput, setBufferInput] = useState(
    String(CONNECTION_EVALUATION_DEFAULTS.boardingBuffer),
  );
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
      setSavedOutcome({
        watch: outcome.response.watch,
        storageMode: outcome.response.storageMode,
      });
      return;
    }

    const unconfirmed =
      outcome.status >= 500 ||
      outcome.response.error.code === 'WATCH_ERROR' ||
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

  const verdictHref = `/watch/${fixtureCase}/?serviceDate=${encodeURIComponent(
    CONNECTION_EVALUATION_DEFAULTS.serviceDate,
  )}&walkMinutes=${walkMinutes ?? CONNECTION_EVALUATION_DEFAULTS.walkMinutes}&boardingBuffer=${
    boardingBuffer ?? CONNECTION_EVALUATION_DEFAULTS.boardingBuffer
  }`;

  return (
    <main className="space-y-6 py-4">
      <header className="space-y-3 border-b border-line pb-4">
        <div className="flex flex-wrap items-center gap-4">
          <Link
            href="/connection/"
            className="inline-flex min-h-11 items-center gap-1 type-body text-ink underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
          >
            <span className="foggy-icon" aria-hidden="true">
              arrow_back
            </span>
            <span>Back to Connection</span>
          </Link>
          <Link
            href="/"
            className="inline-flex min-h-11 items-center px-2 type-body text-ink underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
          >
            Today
          </Link>
        </div>

        <div className="space-y-2">
          <p className="type-label">S4 · Connection setup · Synthetic demo</p>
          <h1 className="type-editorial">Configure fixture transfer allowances.</h1>
          <p className="type-small text-muted">
            Fixture-only service picker (no live rail search or save). Evaluated via{' '}
            <span className="type-data-small">POST /connection/evaluate</span>.
          </p>
        </div>
      </header>

      <div className="grid grid-cols-1 gap-8 lg:grid-cols-12">
        <section aria-label="Fixture setup" className="space-y-5 lg:col-span-7">
          <div className="space-y-2 border-t border-b border-line py-3">
            <p className="type-label">Fixture-only services &amp; interchange</p>
            <p className="type-data text-ink">
              {CONNECTION_EVALUATION_DEFAULTS.train1Id} (PRYJ → {CONNECTION_EVALUATION_DEFAULTS.interchange})
              {' · '}
              {CONNECTION_EVALUATION_DEFAULTS.train2Id} ({CONNECTION_EVALUATION_DEFAULTS.interchange} → PNBE)
            </p>
            <p className="type-data-small">
              Fixed fixture service date: {CONNECTION_EVALUATION_DEFAULTS.serviceDate} (IST)
            </p>
          </div>

          <fieldset className="space-y-2 border-0 p-0">
            <legend className="type-label">Fixture case</legend>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
              {CASES.map((item) => {
                const selected = fixtureCase === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    aria-pressed={selected}
                    onClick={() => setFixtureCase(item.id)}
                    className={`flex min-h-12 flex-col items-start justify-center rounded-[var(--radius-sm)] border px-3 py-2 text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent ${
                      selected
                        ? 'border-ink bg-accent-tint text-ink'
                        : 'border-line bg-surface text-text'
                    }`}
                  >
                    <span className="type-h3">{item.label}</span>
                    <span className="type-small text-muted">{item.detail}</span>
                  </button>
                );
              })}
            </div>
          </fieldset>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <label className="block space-y-1">
              <span className="type-label block">Walk minutes (0–1440)</span>
              <input
                type="number"
                inputMode="numeric"
                min={0}
                max={1440}
                step={1}
                value={walkInput}
                onChange={(e) => setWalkInput(e.target.value)}
                className="min-h-11 w-full rounded-[var(--radius-sm)] border border-line bg-surface px-3 type-data text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
              />
            </label>

            <label className="block space-y-1">
              <span className="type-label block">Boarding buffer (0–1440)</span>
              <input
                type="number"
                inputMode="numeric"
                min={0}
                max={1440}
                step={1}
                value={bufferInput}
                onChange={(e) => setBufferInput(e.target.value)}
                className="min-h-11 w-full rounded-[var(--radius-sm)] border border-line bg-surface px-3 type-data text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
              />
            </label>
          </div>

          {!inputValid ? (
            <StateBlock
              variant="error"
              title="Invalid allowances."
              body="Enter whole numbers from 0 to 1440 for walk minutes and boarding buffer."
            />
          ) : null}
        </section>

        <section aria-label="Evaluation preview" className="space-y-4 lg:col-span-5">
          <h2 className="type-label">Setup preview</h2>

          {!apiBase ? (
            <StateBlock
              variant="error"
              title="Connection evaluation unavailable."
              body="API base URL is not configured."
            />
          ) : !inputValid ? (
            <StateBlock
              variant="empty"
              title="Fix allowances to evaluate."
              body="Preview updates once both whole-minute inputs are valid."
            />
          ) : loading ? (
            <StateBlock
              variant="loading"
              title="Evaluating fixture connection…"
              body="Checking transfer margin and heuristic estimate."
            />
          ) : apiError ? (
            <StateBlock
              variant="error"
              title="Could not evaluate connection."
              body={apiError.message}
            />
          ) : evaluated && evaluated.verdict === 'unknown' ? (
            <StateBlock
              variant="partial"
              title="Cannot evaluate in current mode."
              body={evaluated.verdictLine}
            />
          ) : evaluated?.source === 'synthetic fixture' && evaluated.verdict !== 'unknown' ? (
            <div className="space-y-3 border-t border-b border-line py-4">
              <p className="type-label">
                Case: {evaluated.fixtureCase} · Source: {evaluated.source}
              </p>
              <p className="type-h2">
                {formatTransferPreview(
                  evaluated.marginMinutes,
                  evaluated.interchange.code,
                  evaluated.walkMinutes,
                  evaluated.boardingBuffer,
                )}
              </p>
              <div className="space-y-1">
                <p className="type-data-small text-ink">Model score: {evaluated.score}/99</p>
                <p className="type-small text-muted">
                  Uncalibrated estimate, not odds of making the train.
                </p>
              </div>
            </div>
          ) : null}

          <div className="space-y-2">
            {canSeeVerdict ? (
              <Link
                href={verdictHref}
                className="inline-flex min-h-12 w-full items-center justify-center rounded-[var(--radius-card)] bg-accent px-6 type-body font-semibold text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
              >
                See verdict
              </Link>
            ) : (
              <button
                type="button"
                disabled
                className="inline-flex min-h-12 w-full items-center justify-center rounded-[var(--radius-card)] bg-accent px-6 type-body font-semibold text-white opacity-50"
              >
                See verdict
              </button>
            )}

            <button
              type="button"
              disabled={!canSeeVerdict || saving}
              aria-busy={saving}
              onClick={handleSaveWatch}
              className="inline-flex min-h-12 w-full items-center justify-center rounded-[var(--radius-card)] border border-line bg-surface px-6 type-body font-medium text-ink disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
            >
              {saving ? 'Saving watch…' : 'Save connection watch'}
            </button>

            {savedOutcome ? (
              <div className="space-y-2 rounded-[var(--radius-card)] border border-line bg-surface p-4">
                <p className="type-label text-safe">Saved to this device</p>
                <p className="type-small text-text">
                  Saved {savedOutcome.watch.verdict.source === 'railradar' ? 'RailRadar' : savedOutcome.watch.verdict.fixtureCase} snapshot. No reminders or sync
                  are enabled.
                </p>
                {savedOutcome.storageMode === 'memory' ? (
                  <p className="type-small text-muted">
                    Local memory: saved watches disappear when the API restarts.
                  </p>
                ) : null}
                <div className="flex flex-wrap items-center gap-4 pt-1">
                  <Link
                    href={`/watch/saved/?id=${encodeURIComponent(savedOutcome.watch.id)}`}
                    className="inline-flex min-h-11 items-center type-body text-ink underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                  >
                    Open saved watch
                  </Link>
                  <Link
                    href="/#saved-watches"
                    className="inline-flex min-h-11 items-center type-body text-ink underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                  >
                    Saved watches on Today
                  </Link>
                </div>
              </div>
            ) : null}

            {saveError ? (
              <StateBlock
                variant="error"
                title="Could not save watch."
                body={saveError.message}
                action={
                  saveError.unconfirmed
                    ? { label: 'Check Saved watches', href: '/#saved-watches' }
                    : undefined
                }
              />
            ) : null}

            <p className="type-small text-muted">
              See verdict does not save. Saving stores a snapshot for this browser only.
            </p>
          </div>
        </section>
      </div>
    </main>
  );
}
