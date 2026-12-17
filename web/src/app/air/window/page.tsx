'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { AppBar } from '@/components/AppBar';
import { ProgressButton, TapPillGroup } from '@/components/MotionControls';
import { Rule } from '@/components/Rule';
import { Skeleton, SkeletonHandoff } from '@/components/Skeleton';
import { SlotRow } from '@/components/SlotRow';
import { StateBlock } from '@/components/StateBlock';
import { fetchAirWindow, getActivePlace, scheduleAirReminder } from '@/lib/api';
import { getDemoMode, getLocalSettings } from '@/lib/device';
import { formatHHmm } from '@/lib/format';
import { useDebugState } from '@/lib/motion';
import type { AirWindow } from '@/lib/types';

export default function AirWindowPage() {
  const debugState = useDebugState();
  const [activity, setActivity] = useState<'fielding' | 'batting' | 'running'>('fielding');
  const [data, setData] = useState<(AirWindow & { demoMode: boolean }) | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [remindNote, setRemindNote] = useState<string | null>(null);

  const load = useCallback(async (act: 'fielding' | 'batting' | 'running') => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const res = await fetchAirWindow(act, getActivePlace());
      setData(res.data);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Air window computation failed.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load(activity);
  }, [activity, load]);

  const effectiveError = debugState === 'error';
  const effectiveLoading = debugState === 'loading' || (loading && !data);
  const effectiveEmpty = debugState === 'empty' || (!loading && data && !data.best);
  const effectiveStale = debugState === 'stale';
  const effectivePartial = debugState === 'partial';

  const bestStationName =
    data?.stations.find((s) => s.includedInRanking)?.name.split(',')[0] ??
    data?.place.label ??
    'nearby';

  async function handleRemind(): Promise<boolean> {
    if (!data?.best) return false;
    const settings = getLocalSettings();
    const res = await scheduleAirReminder({
      placeLabel: data.place.label,
      slotStart: data.best.start,
      slotEnd: data.best.end,
      aqi: data.best.aqi,
      leadMinutes: settings.airWindowLeadMinutes,
    });
    setRemindNote(`Reminder scheduled for ${formatHHmm(res.data.remindAt)}.`);
    return true;
  }

  return (
    <div className="flex min-h-screen flex-col pb-8">
      <AppBar
        title="Air window"
        backHref="/air"
        rightHref="/sources"
        rightLabel="Sources"
        demoMode={data?.demoMode ?? getDemoMode()}
      />

      <main className="flex flex-1 flex-col gap-6 px-4 pt-6">
        <div className="flex flex-col gap-1">
          <span className="type-label">Activity intensity</span>
          <TapPillGroup
            ariaLabel="Activity intensity"
            value={activity}
            onChange={setActivity}
            options={[
              { value: 'fielding', label: 'Fielding' },
              { value: 'batting', label: 'Batting' },
              { value: 'running', label: 'Running' },
            ]}
          />
        </div>

        {effectiveError || errorMsg ? (
          <StateBlock
            variant="error"
            title="Could not rank air slots"
            body={errorMsg || 'Air and weather feeds did not respond.'}
            action={{ label: 'Retry', onClick: () => load(activity) }}
          />
        ) : null}

        {effectiveStale ? (
          <StateBlock
            variant="stale"
            title="Cached station baseline"
            body="One or more stations are over 3 hours old and excluded from ranking."
          />
        ) : null}

        {effectivePartial ? (
          <StateBlock
            variant="partial"
            title="CPCB stations partial"
            body="Ranking uses Open-Meteo hourly US AQI series beyond 3 hours."
          />
        ) : null}

        {effectiveEmpty ? (
          <StateBlock
            variant="empty"
            title="No 90-minute outdoor window available."
            body="Try another location or check station details."
          />
        ) : null}

        {!effectiveError && !effectiveEmpty ? (
          <SkeletonHandoff
            loading={effectiveLoading}
            minHeight={280}
            skeleton={
              <div className="flex flex-col gap-4">
                <Skeleton height={30} width="75%" />
                <Skeleton height={22} width="60%" />
                <Skeleton height={72} />
                <Skeleton height={72} />
              </div>
            }
          >
            {data && data.best ? (
              <div className="flex flex-col gap-6">
                <section className="flex flex-col gap-2">
                  <h2 className="type-h2">
                    {formatHHmm(data.best.start)} to {formatHHmm(data.best.end)} is your window.
                  </h2>
                  <div className="flex flex-wrap gap-4 type-data">
                    <span>
                      {data.best.aqiScale === 'US' ? 'US AQI' : 'AQI'} {data.best.aqi}
                    </span>
                    <span>{bestStationName}</span>
                    <span>wind {data.best.windKph} km/h</span>
                  </div>
                </section>

                <ProgressButton
                  label="Remind me 20 minutes before"
                  outcomeLabel="Scheduled"
                  onAction={handleRemind}
                />

                {remindNote ? <p className="type-small text-[var(--ink)]">{remindNote}</p> : null}

                <Rule />

                <section className="flex flex-col gap-2">
                  <span className="type-label">Top three 90-minute slots</span>
                  <div className="overflow-hidden rounded-[var(--radius)] border border-[var(--line)]">
                    {data.slots.map((slot, idx) => (
                      <SlotRow key={slot.start} slot={slot} best={idx === 0} />
                    ))}
                  </div>
                </section>

                <p className="type-small">{data.caveat}</p>
              </div>
            ) : null}
          </SkeletonHandoff>
        ) : null}
      </main>
    </div>
  );
}
