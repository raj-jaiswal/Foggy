'use client';

import { useRouter } from 'next/navigation';
import React, { useEffect, useState } from 'react';
import { AppBar } from '@/components/AppBar';
import {
  ProgressButton,
  SearchExpandField,
  TapPillGroup,
} from '@/components/MotionControls';
import { Skeleton } from '@/components/Skeleton';
import { StateBlock } from '@/components/StateBlock';
import {
  createConnectionWatch,
  fetchInterchanges,
  fetchRailSearch,
} from '@/lib/api';
import { getDemoMode } from '@/lib/device';
import { formatDurationMinutes, todayIstYmd } from '@/lib/format';
import { useDebugState } from '@/lib/motion';
import type { InterchangeOption, TrainSearchHit } from '@/lib/types';

export default function ConnectionSetupPage() {
  const router = useRouter();
  const debugState = useDebugState();

  const [train1, setTrain1] = useState<TrainSearchHit>({
    trainNumber: '12309',
    trainName: 'Rajendra Nagar - New Delhi Tejas Rajdhani',
    fromCode: 'RJPB',
    toCode: 'NDLS',
    routeLabel: 'Rajendra Nagar - New Delhi',
  });
  const [train2, setTrain2] = useState<TrainSearchHit>({
    trainNumber: '12393',
    trainName: 'Sampoorna Kranti Express',
    fromCode: 'RJPB',
    toCode: 'NDLS',
    routeLabel: 'Rajendra Nagar - New Delhi',
  });
  const [dateChoice, setDateChoice] = useState<'today' | 'tomorrow'>('today');
  const [interchanges, setInterchanges] = useState<InterchangeOption[]>([]);
  const [interchangeCode, setInterchangeCode] = useState('DDU');
  const [walkMinutes, setWalkMinutes] = useState(12);
  const [boardingBuffer, setBoardingBuffer] = useState(12);
  const [loadingInterchange, setLoadingInterchange] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const journeyDate = todayIstYmd(dateChoice === 'tomorrow' ? 1 : 0);

  useEffect(() => {
    let cancelled = false;
    async function detect() {
      setLoadingInterchange(true);
      setErrorMsg(null);
      try {
        const res = await fetchInterchanges(
          train1.trainNumber,
          train2.trainNumber,
          journeyDate
        );
        if (cancelled) return;
        setInterchanges(res.data.interchanges);
        if (res.data.interchanges.length > 0) {
          setInterchangeCode(res.data.interchanges[0].code);
        }
      } catch (err) {
        if (!cancelled) {
          setErrorMsg(err instanceof Error ? err.message : 'Could not detect interchange.');
        }
      } finally {
        if (!cancelled) setLoadingInterchange(false);
      }
    }
    detect();
    return () => {
      cancelled = true;
    };
  }, [train1.trainNumber, train2.trainNumber, journeyDate]);

  const selectedInterchange =
    interchanges.find((c) => c.code === interchangeCode) ??
    interchanges[0] ?? {
      code: 'DDU',
      name: 'Pt. DD Upadhyaya Jn',
      gapMinutes: 53,
      leg1Arrival: '',
      leg2Departure: '',
    };

  const spareAfterWalk = Math.max(
    0,
    selectedInterchange.gapMinutes - walkMinutes - boardingBuffer
  );

  async function handleSubmit(): Promise<boolean> {
    setErrorMsg(null);
    try {
      const res = await createConnectionWatch({
        train1Number: train1.trainNumber,
        train2Number: train2.trainNumber,
        journeyDate,
        interchangeCode: selectedInterchange.code,
        walkMinutes,
        boardingBuffer,
      });
      router.push(`/watch/${encodeURIComponent(res.data.watch.id)}`);
      return true;
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to create connection watch.');
      return false;
    }
  }

  return (
    <div className="flex min-h-screen flex-col pb-8">
      <AppBar title="Connection watch" backHref="/watch/new" demoMode={getDemoMode()} />

      <main className="flex flex-1 flex-col gap-6 px-4 pt-6">
        {debugState === 'loading' ? <Skeleton height={240} /> : null}
        {debugState === 'empty' ? (
          <StateBlock
            variant="empty"
            title="Pick two trains to check their interchange."
            body="Search by train number or route name."
          />
        ) : null}
        {debugState === 'stale' ? (
          <StateBlock
            variant="stale"
            title="Cached schedules"
            body="Train schedules are served from cache."
          />
        ) : null}
        {debugState === 'partial' ? (
          <StateBlock
            variant="partial"
            title="Historical delay profile missing"
            body="Using scheduled times and live status only."
          />
        ) : null}
        {debugState === 'error' || errorMsg ? (
          <StateBlock
            variant="error"
            title="Train check failed"
            body={errorMsg || 'RailRadar rejected this train number or date.'}
            action={{ label: 'Retry', onClick: () => setErrorMsg(null) }}
          />
        ) : null}

        <SearchExpandField
          label="First train"
          placeholder="Search train number or name"
          valueText={`${train1.trainNumber} | ${train1.routeLabel}`}
          onSearch={async (q) => (await fetchRailSearch(q)).data.trains}
          onSelect={setTrain1}
          getKey={(t) => `t1-${t.trainNumber}`}
          renderRow={(t) => ({
            title: `${t.trainNumber} | ${t.trainName}`,
            subtitle: t.routeLabel,
          })}
        />

        <SearchExpandField
          label="Connecting train"
          placeholder="Search second train"
          valueText={`${train2.trainNumber} | ${train2.routeLabel}`}
          onSearch={async (q) => (await fetchRailSearch(q)).data.trains}
          onSelect={setTrain2}
          getKey={(t) => `t2-${t.trainNumber}`}
          renderRow={(t) => ({
            title: `${t.trainNumber} | ${t.trainName}`,
            subtitle: t.routeLabel,
          })}
        />

        <div className="flex flex-col gap-1">
          <span className="type-label">Journey date</span>
          <TapPillGroup
            ariaLabel="Journey date"
            value={dateChoice}
            onChange={setDateChoice}
            options={[
              { value: 'today', label: 'Today' },
              { value: 'tomorrow', label: 'Tomorrow' },
            ]}
          />
        </div>

        <div className="flex flex-col gap-1">
          <span className="type-label">Interchange station</span>
          {loadingInterchange ? (
            <Skeleton height={48} />
          ) : (
            <select
              value={selectedInterchange.code}
              onChange={(e) => setInterchangeCode(e.target.value)}
              className="min-h-[48px] w-full rounded-[var(--radius)] border border-[var(--line)] bg-[var(--surface)] px-3 type-data"
            >
              {(interchanges.length > 0 ? interchanges : [selectedInterchange]).map((c) => (
                <option key={c.code} value={c.code}>
                  {c.name} ({c.code}) | {formatDurationMinutes(c.gapMinutes)}
                </option>
              ))}
            </select>
          )}
        </div>

        <div className="flex flex-col gap-1">
          <span className="type-label">Walking time between platforms</span>
          <TapPillGroup
            ariaLabel="Walking time"
            value={walkMinutes}
            onChange={setWalkMinutes}
            options={[
              { value: 5, label: 'Same platform 5' },
              { value: 12, label: 'Same station 12' },
              { value: 45, label: 'Change station 45' },
            ]}
          />
        </div>

        <div className="flex flex-col gap-1">
          <span className="type-label">Boarding buffer</span>
          <TapPillGroup
            ariaLabel="Boarding buffer"
            value={boardingBuffer}
            onChange={setBoardingBuffer}
            options={[
              { value: 20, label: 'Relaxed 20' },
              { value: 12, label: 'Normal 12' },
              { value: 5, label: 'Tight 5' },
            ]}
          />
        </div>

        <p className="type-small text-[var(--ink)]">
          You&apos;d have {spareAfterWalk} minutes at {selectedInterchange.code} after a {walkMinutes} minute walk and {boardingBuffer} minute buffer.
        </p>

        <ProgressButton
          label="Watch this connection"
          outcomeLabel="Watching"
          onAction={handleSubmit}
          className="w-full"
        />

        <p className="type-small">Unofficial Indian Railways data via RailRadar.</p>
      </main>
    </div>
  );
}
