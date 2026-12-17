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
  createDepartureWatch,
  fetchPlaces,
  getActivePlace,
  previewDeparture,
} from '@/lib/api';
import {
  getDemoMode,
  getLocalSettings,
  getPrepMinutes,
  setPrepMinutes as storePrepMinutes,
} from '@/lib/device';
import { formatHHmm, todayIstYmd } from '@/lib/format';
import { useDebugState } from '@/lib/motion';
import type { PlaceOption, WatchDetailDeparture } from '@/lib/types';

export default function DepartureSetupPage() {
  const router = useRouter();
  const debugState = useDebugState();
  const settings = getLocalSettings();

  const [label, setLabel] = useState('');
  const [dateYmd, setDateYmd] = useState(() => todayIstYmd(1));
  const [timeHHmm, setTimeHHmm] = useState('09:00');
  const [place, setPlace] = useState<PlaceOption>({
    lat: 25.6127,
    lng: 85.1376,
    label: 'Gandhi Maidan, Patna',
    subtitle: 'Central Patna',
  });
  const [mode, setMode] = useState<'two-wheeler' | 'car' | 'auto'>('car');
  const [prepMinutes, setPrepMinutes] = useState<number>(() => getPrepMinutes());
  const [buffer, setBuffer] = useState<number>(15);
  const [preview, setPreview] = useState<WatchDetailDeparture | null>(null);
  const [loadingPreview, setLoadingPreview] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const deadlineIso = `${dateYmd}T${timeHHmm}:00+05:30`;

  useEffect(() => {
    storePrepMinutes(prepMinutes);
  }, [prepMinutes]);

  useEffect(() => {
    let cancelled = false;
    async function updatePreview() {
      setLoadingPreview(true);
      try {
        const res = await previewDeparture({
          label: label.trim() || 'Paper 2, 09:00',
          place,
          originPlace: getActivePlace(),
          deadline: deadlineIso,
          mode,
          arrivalBuffer: buffer,
          prepMinutes,
        });
        if (!cancelled) setPreview(res.data.plan);
      } catch {
        // Keep last preview if transient error
      } finally {
        if (!cancelled) setLoadingPreview(false);
      }
    }
    updatePreview();
    return () => {
      cancelled = true;
    };
  }, [label, place, deadlineIso, mode, buffer, prepMinutes]);

  async function handleSubmit(): Promise<boolean> {
    setErrorMsg(null);
    const finalLabel = label.trim() || `Paper 2, ${timeHHmm}`;
    try {
      const res = await createDepartureWatch({
        label: finalLabel,
        place,
        originPlace: getActivePlace(),
        deadline: deadlineIso,
        mode,
        arrivalBuffer: buffer,
        prepMinutes,
      });
      router.push(`/watch/${encodeURIComponent(res.data.watch.id)}/wake`);
      return true;
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not save departure watch.');
      return false;
    }
  }

  return (
    <div className="flex min-h-screen flex-col pb-8">
      <AppBar title="Departure watch" backHref="/watch/new" demoMode={getDemoMode()} />

      <main className="flex flex-1 flex-col gap-6 px-4 pt-6">
        {debugState === 'loading' ? <Skeleton height={240} /> : null}
        {debugState === 'empty' ? (
          <StateBlock
            variant="empty"
            title="Set a deadline and destination."
            body="Foggy computes your wake time from OSRM travel time and Open-Meteo visibility."
          />
        ) : null}
        {debugState === 'stale' ? (
          <StateBlock
            variant="stale"
            title="Cached travel estimate"
            body="Route duration is older than 24 hours."
          />
        ) : null}
        {debugState === 'partial' ? (
          <StateBlock
            variant="partial"
            title="Fog forecast unavailable"
            body="Showing free-flow travel time without a fog multiplier."
          />
        ) : null}
        {debugState === 'error' || errorMsg ? (
          <StateBlock
            variant="error"
            title="Could not compute wake time"
            body={errorMsg || 'OSRM or Open-Meteo did not respond.'}
            action={{ label: 'Retry', onClick: () => setErrorMsg(null) }}
          />
        ) : null}

        <div className="flex flex-col gap-1">
          <label htmlFor="dep-label" className="type-label">
            What is it?
          </label>
          <input
            id="dep-label"
            type="text"
            value={label}
            onChange={(e) => setLabel(e.target.value)}
            placeholder="Paper 2"
            className="min-h-[48px] w-full rounded-[var(--radius)] border border-[var(--line)] bg-[var(--surface)] px-4 type-body text-[var(--ink)] placeholder:text-[var(--muted)]"
          />
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div className="flex flex-col gap-1">
            <label htmlFor="dep-date" className="type-label">
              Date
            </label>
            <input
              id="dep-date"
              type="date"
              value={dateYmd}
              onChange={(e) => setDateYmd(e.target.value)}
              className="min-h-[48px] w-full rounded-[var(--radius)] border border-[var(--line)] bg-[var(--surface)] px-3 type-data"
            />
          </div>
          <div className="flex flex-col gap-1">
            <label htmlFor="dep-time" className="type-label">
              Deadline
            </label>
            <input
              id="dep-time"
              type="time"
              value={timeHHmm}
              onChange={(e) => setTimeHHmm(e.target.value)}
              className="min-h-[48px] w-full rounded-[var(--radius)] border border-[var(--line)] bg-[var(--surface)] px-3 type-data"
            />
          </div>
        </div>

        <div className="flex flex-col gap-2">
          <SearchExpandField
            label="Where?"
            placeholder="Search exam hall, station, office"
            valueText={place.label}
            onSearch={async (q) => (await fetchPlaces(q)).data.places}
            onSelect={setPlace}
            getKey={(p) => `${p.lat},${p.lng}-${p.label}`}
            renderRow={(p) => ({ title: p.label, subtitle: p.subtitle })}
          />
          <div className="flex flex-wrap gap-2">
            {settings.savedPlaces.map((sp) => (
              <button
                key={sp.label}
                type="button"
                onClick={() => setPlace(sp)}
                className={`min-h-[44px] rounded-[var(--radius-sm)] border px-3 type-small ${
                  sp.label === place.label
                    ? 'border-[var(--line)] bg-[var(--accent-tint)] text-[var(--ink)]'
                    : 'border-[var(--line)] bg-[var(--surface)] text-[var(--muted)]'
                }`}
              >
                {sp.label}
              </button>
            ))}
          </div>
        </div>

        <div className="flex flex-col gap-1">
          <span className="type-label">How are you getting there?</span>
          <TapPillGroup
            ariaLabel="Travel mode"
            value={mode}
            onChange={setMode}
            options={[
              { value: 'two-wheeler', label: 'Two-wheeler' },
              { value: 'car', label: 'Car' },
              { value: 'auto', label: 'Auto' },
            ]}
          />
        </div>

        <div className="flex items-center justify-between rounded-[var(--radius)] border border-[var(--line)] bg-[var(--surface)] px-4 py-2">
          <div className="flex flex-col">
            <span className="type-label">Morning prep</span>
            <span className="type-data">{prepMinutes} min</span>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              aria-label="Decrease prep time"
              onClick={() => setPrepMinutes((p) => Math.max(10, p - 5))}
              className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-[var(--radius)] border border-[var(--line)] type-data"
            >
              -
            </button>
            <button
              type="button"
              aria-label="Increase prep time"
              onClick={() => setPrepMinutes((p) => Math.min(120, p + 5))}
              className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-[var(--radius)] border border-[var(--line)] type-data"
            >
              +
            </button>
          </div>
        </div>

        <div className="flex flex-col gap-1">
          <span className="type-label">Arrival buffer</span>
          <TapPillGroup
            ariaLabel="Arrival buffer"
            value={buffer}
            onChange={setBuffer}
            options={[
              { value: 15, label: "I can't be late 15" },
              { value: 10, label: 'Normal 10' },
              { value: 5, label: 'Tight 5' },
            ]}
          />
        </div>

        {loadingPreview && !preview ? (
          <Skeleton height={24} />
        ) : preview ? (
          <p className="type-small text-[var(--ink)]">
            <span className="type-data">
              {formatHHmm(deadlineIso)} - {preview.travelMinutes} min drive - {preview.bufferMinutes} min buffer - {preview.prepMinutes} min prep = {formatHHmm(preview.wakeBy)}.
            </span>
          </p>
        ) : null}

        <ProgressButton
          label="Set the wake time"
          outcomeLabel="Wake set"
          onAction={handleSubmit}
          className="w-full"
        />
      </main>
    </div>
  );
}
