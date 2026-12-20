'use client';

import { CutoffCountdown } from '@/components/CutoffCountdown';
import { Icon } from '@/components/Icon';
import { ShareAction } from '@/components/ShareAction';

import type { ApiResult, ConnectionEvaluation, LiveConnectionEvaluation, TrainLeg } from '@foggy/types';
import Link from 'next/link';
import { type FormEvent, useEffect, useRef, useState } from 'react';
import { StateBlock } from '@/components/StateBlock';
import { FrostCard } from '@/components/winter/FrostCard';
import { PixelTrain } from '@/components/winter/PixelDoodles';
import {
  btnPrimaryClass,
  btnSecondaryClass,
  winterInputClass,
} from '@/components/winter/PlayfulControls';
import { pageContainerClass, WinterHeroShell } from '@/components/winter/WinterHeroShell';
import { evaluateConnection } from '@/lib/api';
import { formatIstDateTime } from '@/lib/forecastText';
import { createWatch } from '@/lib/watchApi';

function Report({ leg, arrival, now }: { leg: TrainLeg; arrival: boolean; now: number }) {
  const minutes = leg.lastReportAt ? Math.floor((now - Date.parse(leg.lastReportAt)) / 60_000) : null;
  return (
    <FrostCard className="space-y-2">
      <section className="space-y-2">
        <h2 className="type-label text-accent">
          Train {leg.trainNumber} &middot; Expected {arrival ? 'arrival' : 'departure'}
        </h2>
        <p className="type-h2">{formatIstDateTime(arrival ? leg.expectedArrival : leg.expectedDeparture)}</p>
        <p className="type-data">Delay {leg.delayMinutes} min &middot; Platform {leg.platform ?? 'unknown'}</p>
        <p className="type-small text-muted">
          {leg.lastReportAt ? `RailRadar report · ${formatIstDateTime(leg.lastReportAt)}` : 'Report time unknown'}
          {minutes !== null && minutes >= 0 && ` · ${minutes} min ago`}
        </p>
      </section>
    </FrostCard>
  );
}

export function LiveVerdict({ result }: { result: LiveConnectionEvaluation }) {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 60_000);
    return () => window.clearInterval(timer);
  }, []);
  return (
    <section aria-label="Connection verdict" className="space-y-5">
      <FrostCard className="space-y-2">
        <p className="type-label text-accent">{result.provider} &middot; {result.verdict}</p>
        <h1 className="type-editorial type-verdict">{result.verdictLine}</h1>
        <p className="type-body">
          Includes {result.walkMinutes} min walking and a {result.boardingBuffer} min boarding buffer.
        </p>
        <p className="type-small text-muted">Estimated score {result.score}/99. {result.scoreLabel}</p>
      </FrostCard>
      <FrostCard className="space-y-3">
        <h2 className="type-h3">Why</h2>
        {result.reasons.map(({ label, detail }) => (
          <p key={label} className="type-body"><strong>{label}</strong> &middot; {detail}</p>
        ))}
      </FrostCard>
      <Report leg={result.leg1} arrival now={now} />
      <Report leg={result.leg2} arrival={false} now={now} />
      <p className="type-body">Latest arrival &middot; {formatIstDateTime(result.impossibleAt)}<CutoffCountdown at={result.impossibleAt} /></p>
      <p className="type-small text-muted">Unofficial Indian Railways data &middot; Seat availability is unverified.</p>
    </section>
  );
}

/** Keep live verdict in this view so navigation or hydration never repeats a paid lookup. */
export function LiveConnectionScreen() {
  const [result, setResult] = useState<ApiResult<ConnectionEvaluation> | null>(null);
  const [lastQuery, setLastQuery] = useState<{
    train1Id: string; train2Id: string; serviceDate: string; interchange: string;
    walkMinutes: number; boardingBuffer: number;
  } | null>(null);
  const [saved, setSaved] = useState('');
  const [error, setError] = useState('');
  const [istDates] = useState(() => {
    const day = (offset: number) => new Date(Date.now() + 330 * 60000 + offset * 86400000).toISOString().slice(0, 10);
    return { yesterday: day(-1), today: day(0), tomorrow: day(1) };
  });
  const [serviceDate, setServiceDate] = useState(istDates.today);
  const [dateError, setDateError] = useState('');
  const [busy, setBusy] = useState(false);
  const pending = useRef(false);

  async function runCheck(payload: NonNullable<typeof lastQuery>) {
    if (pending.current) return;
    pending.current = true;
    setBusy(true);
    setLastQuery(payload);
    try {
      setResult(await evaluateConnection(payload));
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }

  async function save(verdict: LiveConnectionEvaluation) {
    if (pending.current) return;
    pending.current = true;
    setBusy(true);
    setError('');
    try {
      const { response } = await createWatch({
        train1Id: verdict.leg1.trainNumber,
        train2Id: verdict.leg2.trainNumber,
        serviceDate: verdict.leg1.scheduledArrival.slice(0, 10),
        interchange: verdict.interchange.code,
        walkMinutes: verdict.walkMinutes,
        boardingBuffer: verdict.boardingBuffer,
      });
      if (response.ok) {
        setSaved(response.watch.id);
        return response.watch.id;
      }
      setError(response.error.message);
    } finally {
      setBusy(false);
      pending.current = false;
    }
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const value = (key: string) => String(form.get(key)).trim();
    await runCheck({
      train1Id: value('train1Id'),
      train2Id: value('train2Id'),
      serviceDate: value('serviceDate'),
      interchange: value('interchange').toUpperCase(),
      walkMinutes: Number(value('walkMinutes')),
      boardingBuffer: Number(value('boardingBuffer')),
    });
  }

  const suggestedDate = result?.ok && result.source === 'unavailable' && result.reason
    ? /arrival date \((\d{4}-\d{2}-\d{2})\) differs/.exec(result.reason)?.[1]
    : undefined;

  return (
    <main className="w-full">
      <WinterHeroShell variant="compact" className="space-y-4">
        <Link href="/" className={btnSecondaryClass}>
          <Icon name="back" />
          <span>Back to Today</span>
        </Link>
        <div className="flex items-center justify-between gap-6">
          <div className="space-y-1">
            <p className="type-label text-accent">Live train check · RailRadar</p>
            <h1 className="type-h1">Check a train connection</h1>
          </div>
          <PixelTrain className="hidden h-14 w-16 shrink-0 sm:block" />
        </div>
      </WinterHeroShell>

      <div className={`${pageContainerClass} py-10`}>
        <div className="max-w-2xl space-y-6">
          <div hidden={!!result}>
            <FrostCard>
              <p className="type-small mb-4 text-muted">
                Unofficial Indian Railways data. Sample inputs only work in demo mode. Enter real train numbers here or{' '}
                <Link className="underline" href="/connection/">try the DDU worked example</Link>.
              </p>
              <form onSubmit={submit}>
                <fieldset disabled={busy} className="min-w-0 space-y-5">
                  <div className="grid grid-cols-2 gap-4">
                    <label className="type-small min-w-0 space-y-1.5">
                      <span className="type-label block">Incoming train</span>
                      <input className={winterInputClass} name="train1Id" inputMode="numeric" required pattern="[0-9]{5,6}" />
                    </label>
                    <label className="type-small min-w-0 space-y-1.5">
                      <span className="type-label block">Onward train</span>
                      <input className={winterInputClass} name="train2Id" inputMode="numeric" required pattern="[0-9]{5,6}" />
                    </label>
                  </div>
                  <label className="type-small block space-y-1.5">
                    <span className="type-label block">Interchange station code</span>
                    <input name="interchange" required pattern="[A-Za-z]{2,5}" placeholder="DDU" className={`${winterInputClass} uppercase`} />
                  </label>
                  <label className="type-small block space-y-1.5">
                    <span className="type-label block">Transfer date at interchange (IST)</span>
                    <input
                      type="date"
                      name="serviceDate"
                      className={winterInputClass}
                      required
                      value={serviceDate}
                      aria-invalid={!!dateError}
                      aria-describedby={dateError ? 'transfer-date-error' : undefined}
                      onInvalid={(event) => {
                        event.preventDefault();
                        setDateError('Transfer date is required.');
                        event.currentTarget.focus();
                      }}
                      onChange={(event) => {
                        setServiceDate(event.currentTarget.value);
                        if (event.currentTarget.value) setDateError('');
                      }}
                    />
                    <div className="flex flex-wrap gap-2 pt-1">
                      {([['Yesterday', istDates.yesterday], ['Today', istDates.today], ['Tomorrow', istDates.tomorrow]] as const).map(([label, date]) => (
                        <button key={label} type="button" onClick={() => { setServiceDate(date); setDateError(''); }}
                          className={`rounded-full border px-3 py-1 type-small ${serviceDate === date ? 'border-accent bg-frost-tint font-semibold text-ink' : 'border-line text-muted'}`}>
                          {label}
                        </button>
                      ))}
                    </div>
                    {dateError && <span id="transfer-date-error" className="type-small block text-blocked">{dateError}</span>}
                  </label>
                  <div className="grid grid-cols-2 gap-4">
                    <label className="type-small min-w-0 space-y-1.5">
                      <span className="type-label block">Walk (min)</span>
                      <input type="number" name="walkMinutes" min="0" max="1440" required defaultValue="8" className={winterInputClass} />
                    </label>
                    <label className="type-small min-w-0 space-y-1.5">
                      <span className="type-label block">Boarding buffer (min)</span>
                      <input type="number" name="boardingBuffer" min="0" max="1440" required defaultValue="4" className={winterInputClass} />
                    </label>
                  </div>
                  <p className="type-small text-muted">
                    Overnight transfers leaving the next IST morning are supported automatically. Each check uses up to two RailRadar lookups (cached for 3 min).
                  </p>
                  <button type="submit" className={`${btnPrimaryClass} w-full`}>
                    {busy ? 'Checking trains…' : 'See verdict'}
                  </button>
                </fieldset>
              </form>
            </FrostCard>
          </div>

          {dateError && (
            <div role="alert">
              <StateBlock variant="error" title="Could not check connection" body={dateError} />
            </div>
          )}

          {result && (
            <div className="space-y-5">
              {!result.ok ? (
                <StateBlock variant="error" title="Could not check connection" body={result.error.message} />
              ) : result.source === 'railradar' ? (
                <LiveVerdict result={result} />
              ) : (
                <StateBlock
                  variant="partial"
                  title="Cannot confirm connection"
                  body={result.source === 'unavailable' ? result.verdictLine : 'Server mode changed. Reload to try again.'}
                />
              )}
              {result.ok && result.source === 'unavailable' && result.reason && (
                <div className="space-y-3">
                  <p className="type-small text-muted">{result.reason}</p>
                  {suggestedDate && lastQuery && (
                    <button type="button" disabled={busy} className={btnPrimaryClass}
                      onClick={() => { setServiceDate(suggestedDate); void runCheck({ ...lastQuery, serviceDate: suggestedDate }); }}>
                      Check for {suggestedDate} instead
                    </button>
                  )}
                </div>
              )}
              {result.ok && result.source === 'railradar' && (
                <div className="space-y-3">
                  {saved ? (
                    <Link href={`/watch/saved/?id=${encodeURIComponent(saved)}`} className={btnPrimaryClass}>
                      Open saved watch
                    </Link>
                  ) : (
                    <button type="button" disabled={busy} className={btnPrimaryClass} onClick={() => save(result)}>
                      Save connection watch
                    </button>
                  )}
                  <ShareAction watchId={saved} saveLive={() => save(result)} />
                  {error && <p role="status" className="type-small text-blocked">{error}</p>}
                </div>
              )}
              <button
                type="button"
                disabled={busy}
                className={btnSecondaryClass}
                onClick={() => {
                  setSaved('');
                  setError('');
                  setResult(null);
                }}
              >
                Edit connection
              </button>
            </div>
          )}
        </div>
      </div>
    </main>
  );
}
