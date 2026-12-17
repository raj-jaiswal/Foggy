'use client';

import { useParams } from 'next/navigation';
import React, { useCallback, useEffect, useState } from 'react';
import { AppBar } from '@/components/AppBar';
import { ProgressButton } from '@/components/MotionControls';
import { NumberBig } from '@/components/NumberBig';
import { Rule } from '@/components/Rule';
import { Skeleton, SkeletonHandoff } from '@/components/Skeleton';
import { StateBlock } from '@/components/StateBlock';
import { createShareCard, fetchWakeWatch, sendWakeToFriend } from '@/lib/api';
import { getDemoMode } from '@/lib/device';
import { formatHHmm, formatMeters } from '@/lib/format';
import { downloadWakeIcs } from '@/lib/ics';
import { useDebugState } from '@/lib/motion';
import { resolveDynamicId } from '@/lib/routeId';
import type { WatchDetailDeparture } from '@/lib/types';

export default function WakeClient() {
  const params = useParams<{ id: string }>();
  const watchId = resolveDynamicId(params?.id, 1);
  const debugState = useDebugState();

  const [plan, setPlan] = useState<WatchDetailDeparture | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [friendEmail, setFriendEmail] = useState('');
  const [friendOpen, setFriendOpen] = useState(false);
  const [shareUrl, setShareUrl] = useState<string | null>(null);
  const [statusNote, setStatusNote] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const res = await fetchWakeWatch(watchId);
      setPlan(res.data.watch);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Wake plan unavailable.');
    } finally {
      setLoading(false);
    }
  }, [watchId]);

  useEffect(() => {
    load();
  }, [load]);

  const effectiveError = debugState === 'error';
  const effectiveLoading = debugState === 'loading' || (loading && !plan);
  const effectiveEmpty = debugState === 'empty';
  const effectiveStale = debugState === 'stale' || Boolean(plan?.weatherReading.stale);
  const effectivePartial = debugState === 'partial';

  const deadlinePassed = plan ? Date.now() > new Date(plan.deadline).getTime() : false;

  return (
    <div className="flex min-h-screen flex-col pb-8">
      <AppBar
        title={plan?.label ?? 'Wake card'}
        backHref="/"
        rightHref="/curve"
        rightLabel="Curve"
        demoMode={getDemoMode()}
      />

      <main className="flex flex-1 flex-col gap-6 px-4 pt-6">
        {effectiveError || errorMsg ? (
          <StateBlock
            variant="error"
            title="Could not load wake plan"
            body={errorMsg || 'Weather or route source did not respond.'}
            action={{ label: 'Retry', onClick: load }}
          />
        ) : null}

        {effectiveStale ? (
          <StateBlock
            variant="stale"
            title="Cached departure check"
            body="Visibility reading is older than 90 minutes."
          />
        ) : null}

        {effectivePartial ? (
          <StateBlock
            variant="partial"
            title="OSRM route estimate cached"
            body="Using last saved free-flow drive time."
          />
        ) : null}

        {effectiveEmpty ? (
          <StateBlock
            variant="empty"
            title="No departure watch yet."
            body="Set a deadline and destination to compute your wake time."
            action={{ label: 'Set departure', onClick: () => (window.location.href = '/watch/departure/new') }}
          />
        ) : null}

        {!effectiveError && !effectiveEmpty ? (
          <SkeletonHandoff
            loading={effectiveLoading}
            minHeight={320}
            skeleton={
              <div className="flex flex-col gap-4">
                <Skeleton height={48} width={140} />
                <Skeleton height={28} width={200} />
                <Skeleton height={96} />
              </div>
            }
          >
            {plan ? (
              <div className="flex flex-col gap-6">
                {plan.deltaMinutes && plan.deltaMinutes < 0 ? (
                  <div className="rounded-[var(--radius)] border border-[var(--line)] bg-[var(--accent-tint)] px-4 py-3 type-small text-[var(--ink)]">
                    Updated {formatHHmm(plan.computedAt)}. Wake time moved{' '}
                    {Math.abs(plan.deltaMinutes)} minutes earlier.
                  </div>
                ) : null}

                {deadlinePassed ? (
                  <div className="rounded-[var(--radius)] border border-[var(--line)] bg-[var(--surface)] px-4 py-3 type-body text-[var(--ink)]">
                    You left at {formatHHmm(plan.leaveBy)}. Fog was{' '}
                    {formatMeters(plan.visibilityAtDeparture.value)}. Arrival buffer{' '}
                    {plan.bufferMinutes} minutes.
                  </div>
                ) : null}

                <section className="flex flex-col gap-2">
                  <span className="type-small">Wake at</span>
                  <NumberBig value={formatHHmm(plan.wakeBy)} />
                  <h2 className="type-h2">Leave by {formatHHmm(plan.leaveBy)}</h2>
                  <p className="type-small">
                    {plan.place.label} | {plan.mode} | free-flow estimate
                  </p>
                </section>

                {plan.deltaMinutes !== null && plan.deltaMinutes !== 0 ? (
                  <p className="type-body font-medium text-[var(--accent)]">
                    {Math.abs(plan.deltaMinutes)} minutes{' '}
                    {plan.deltaMinutes < 0 ? 'earlier' : 'later'} than last night, because visibility is{' '}
                    {formatMeters(plan.visibilityAtDeparture.value)} at departure.
                  </p>
                ) : null}

                <section className="flex flex-col gap-2 rounded-[var(--radius)] border border-[var(--line)] bg-[var(--surface)] p-4">
                  <span className="type-label">Why</span>
                  {plan.reasons.map((r) => (
                    <div key={r.label} className="flex items-baseline justify-between gap-2 border-b border-[var(--line)] py-2 last:border-b-0">
                      <span className="type-label text-[var(--ink)]">{r.label}</span>
                      <span className="type-data text-right">{r.detail}</span>
                    </div>
                  ))}
                  <p className="type-small pt-1 text-[var(--ink)]">
                    {formatHHmm(plan.deadline)} - {plan.travelMinutes} min drive - {plan.bufferMinutes} min buffer - {plan.prepMinutes} min prep = {formatHHmm(plan.wakeBy)}.
                  </p>
                </section>

                <p className="type-body">
                  {formatMeters(plan.visibilityAtDeparture.value)} at departure.{' '}
                  {plan.clearsAt ? `Clears at ${plan.clearsAt}.` : ''}
                </p>

                <p className="type-small">{plan.confidence.reason}</p>

                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      downloadWakeIcs(plan);
                      setStatusNote('Calendar .ics downloaded with 0-minute wake alarm.');
                    }}
                    className="min-h-[48px] rounded-[var(--radius)] border border-[var(--line)] bg-[var(--surface)] px-3 type-body font-semibold text-[var(--ink)] active:bg-[var(--skel)]"
                  >
                    Add to calendar
                  </button>
                  <button
                    type="button"
                    onClick={() => setFriendOpen((v) => !v)}
                    className="min-h-[48px] rounded-[var(--radius)] border border-[var(--line)] bg-[var(--surface)] px-3 type-body font-semibold text-[var(--ink)] active:bg-[var(--skel)]"
                  >
                    Send to a friend
                  </button>
                </div>

                {friendOpen ? (
                  <div className="flex flex-col gap-3 rounded-[var(--radius)] border border-[var(--line)] bg-[var(--surface)] p-4">
                    <label htmlFor="friend-email" className="type-label">
                      Verified SES email address
                    </label>
                    <input
                      id="friend-email"
                      type="email"
                      value={friendEmail}
                      onChange={(e) => setFriendEmail(e.target.value)}
                      placeholder="friend@example.com"
                      className="min-h-[48px] w-full rounded-[var(--radius)] border border-[var(--line)] px-3 type-body"
                    />
                    <ProgressButton
                      label="Send wake card"
                      outcomeLabel="Sent"
                      onAction={async () => {
                        if (!friendEmail.trim()) return false;
                        await sendWakeToFriend(plan.id, friendEmail.trim());
                        setStatusNote(`Wake card sent to ${friendEmail.trim()}.`);
                        setFriendOpen(false);
                        return true;
                      }}
                    />
                  </div>
                ) : null}

                <button
                  type="button"
                  onClick={async () => {
                    const res = await createShareCard(plan.id);
                    if (res.data.url) setShareUrl(res.data.url);
                    else setStatusNote('Share card prepared in demo mode.');
                  }}
                  className="self-start min-h-[44px] rounded-[var(--radius)] border border-[var(--line)] bg-[var(--surface)] px-4 type-small font-semibold text-[var(--ink)]"
                >
                  Share wake card
                </button>

                {statusNote ? <p className="type-small text-[var(--ink)]">{statusNote}</p> : null}
                {shareUrl ? (
                  <p className="type-small">
                    <a href={shareUrl} className="text-[var(--accent)] underline" target="_blank" rel="noreferrer">
                      Open 1080x1350 PNG
                    </a>
                  </p>
                ) : null}

                <Rule />

                {/* S10 Morning re-check history */}
                <section className="flex flex-col gap-3">
                  <span className="type-label">Re-check history</span>
                  {plan.history.length === 0 ? (
                    <p className="type-small">Scheduled re-checks run at T-90 and T-60.</p>
                  ) : (
                    <div className="divide-y divide-[var(--line)] rounded-[var(--radius)] border border-[var(--line)] bg-[var(--surface)]">
                      {plan.history.map((h, idx) => (
                        <div key={`${h.checkedAt}-${idx}`} className="flex flex-col gap-1 px-4 py-3">
                          <div className="flex items-baseline justify-between gap-2">
                            <span className="type-data">
                              {formatHHmm(h.checkedAt)} | wake {formatHHmm(h.wakeBy)}
                            </span>
                            {h.deltaMinutes !== null && h.deltaMinutes !== 0 ? (
                              <span
                                className="type-small font-semibold"
                                style={{
                                  color: h.deltaMinutes < 0 ? 'var(--accent)' : 'var(--muted)',
                                }}
                              >
                                {h.deltaMinutes < 0 ? 'moved earlier' : 'moved later'}
                              </span>
                            ) : null}
                          </div>
                          <span className="type-small">{h.note}</span>
                        </div>
                      ))}
                    </div>
                  )}
                </section>
              </div>
            ) : null}
          </SkeletonHandoff>
        ) : null}
      </main>
    </div>
  );
}
