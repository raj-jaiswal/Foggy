'use client';

import Link from 'next/link';
import React, { useEffect, useState } from 'react';
import { AppBar } from '@/components/AppBar';
import { ProgressButton, ToggleSwitch } from '@/components/MotionControls';
import { Rule } from '@/components/Rule';
import { Skeleton, SkeletonHandoff } from '@/components/Skeleton';
import { StateBlock } from '@/components/StateBlock';
import { deleteAllSettings, fetchSettings, updateSettings } from '@/lib/api';
import { getDefaultSettings } from '@/lib/device';
import { useDebugState } from '@/lib/motion';
import type { UserSettings } from '@/lib/types';

export default function SettingsPage() {
  const debugState = useDebugState();
  const [settings, setSettings] = useState<UserSettings>(() => getDefaultSettings());
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [statusNote, setStatusNote] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      try {
        const res = await fetchSettings();
        if (!cancelled) setSettings(res.data.settings);
      } catch (err) {
        if (!cancelled) {
          setErrorMsg(err instanceof Error ? err.message : 'Could not load settings.');
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    load();
    return () => {
      cancelled = true;
    };
  }, []);

  async function savePatch(patch: Partial<UserSettings>): Promise<boolean> {
    setErrorMsg(null);
    const next = { ...settings, ...patch };
    setSettings(next);
    try {
      const res = await updateSettings(next);
      setSettings(res.data.settings);
      setStatusNote('Settings saved.');
      return true;
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to save settings.');
      return false;
    }
  }

  async function handleDemoToggle(nextVal: boolean) {
    const prev = settings.demoMode;
    setSettings({ ...settings, demoMode: nextVal });
    try {
      await updateSettings({ demoMode: nextVal });
    } catch {
      setSettings({ ...settings, demoMode: prev });
      setErrorMsg('Could not persist demo mode preference.');
    }
  }

  const effectiveError = debugState === 'error';
  const effectiveLoading = debugState === 'loading' || (loading && !settings);

  return (
    <div className="flex min-h-screen flex-col pb-8">
      <AppBar
        title="Settings"
        backHref="/"
        rightHref="/sources"
        rightLabel="Sources"
        demoMode={settings.demoMode}
      />

      <main className="flex flex-1 flex-col gap-6 px-4 pt-6">
        {effectiveError || errorMsg ? (
          <StateBlock
            variant="error"
            title="Settings error"
            body={errorMsg || 'Could not reach settings storage.'}
            action={{ label: 'Retry', onClick: () => setErrorMsg(null) }}
          />
        ) : null}

        {debugState === 'stale' ? (
          <StateBlock
            variant="stale"
            title="Offline settings"
            body="Changes are saved locally and sync on the next visit."
          />
        ) : null}

        {debugState === 'partial' ? (
          <StateBlock
            variant="partial"
            title="SES email unverified"
            body="Verify your email address in SES ap-south-1 before receiving alerts."
          />
        ) : null}

        {debugState === 'empty' ? (
          <StateBlock
            variant="empty"
            title="Default thresholds active."
            body="Adjust alert thresholds, quiet hours, or demo mode below."
          />
        ) : null}

        <SkeletonHandoff
          loading={effectiveLoading}
          minHeight={360}
          skeleton={<Skeleton height={340} />}
        >
          <div className="flex flex-col gap-6">
            <section className="flex flex-col gap-3">
              <span className="type-label">When to alert</span>
              <div className="divide-y divide-[var(--line)] rounded-[var(--radius)] border border-[var(--line)] bg-[var(--surface)]">
                <div className="flex items-center justify-between px-4 py-3">
                  <div>
                    <div className="type-h3">Connection threshold</div>
                    <div className="type-small">Alert under {settings.probabilityThreshold}%</div>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        savePatch({
                          probabilityThreshold: Math.max(40, settings.probabilityThreshold - 5),
                        })
                      }
                      className="min-h-[44px] min-w-[44px] rounded-[var(--radius)] border border-[var(--line)] type-data"
                    >
                      -
                    </button>
                    <span className="type-data w-10 text-center">
                      {settings.probabilityThreshold}
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        savePatch({
                          probabilityThreshold: Math.min(95, settings.probabilityThreshold + 5),
                        })
                      }
                      className="min-h-[44px] min-w-[44px] rounded-[var(--radius)] border border-[var(--line)] type-data"
                    >
                      +
                    </button>
                  </div>
                </div>

                <div className="flex items-center justify-between px-4 py-3">
                  <div>
                    <div className="type-h3">Wake-time change</div>
                    <div className="type-small">Notify when shift reaches {settings.wakeChangeThresholdMinutes} min</div>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        savePatch({
                          wakeChangeThresholdMinutes: Math.max(
                            5,
                            settings.wakeChangeThresholdMinutes - 5
                          ),
                        })
                      }
                      className="min-h-[44px] min-w-[44px] rounded-[var(--radius)] border border-[var(--line)] type-data"
                    >
                      -
                    </button>
                    <span className="type-data w-10 text-center">
                      {settings.wakeChangeThresholdMinutes}
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        savePatch({
                          wakeChangeThresholdMinutes: Math.min(
                            30,
                            settings.wakeChangeThresholdMinutes + 5
                          ),
                        })
                      }
                      className="min-h-[44px] min-w-[44px] rounded-[var(--radius)] border border-[var(--line)] type-data"
                    >
                      +
                    </button>
                  </div>
                </div>

                <div className="flex items-center justify-between px-4 py-3">
                  <div>
                    <div className="type-h3">Air window lead</div>
                    <div className="type-small">Remind {settings.airWindowLeadMinutes} min before slot</div>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        savePatch({
                          airWindowLeadMinutes: Math.max(10, settings.airWindowLeadMinutes - 5),
                        })
                      }
                      className="min-h-[44px] min-w-[44px] rounded-[var(--radius)] border border-[var(--line)] type-data"
                    >
                      -
                    </button>
                    <span className="type-data w-10 text-center">
                      {settings.airWindowLeadMinutes}
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        savePatch({
                          airWindowLeadMinutes: Math.min(60, settings.airWindowLeadMinutes + 5),
                        })
                      }
                      className="min-h-[44px] min-w-[44px] rounded-[var(--radius)] border border-[var(--line)] type-data"
                    >
                      +
                    </button>
                  </div>
                </div>
              </div>
            </section>

            <section className="flex flex-col gap-2">
              <span className="type-label">Quiet hours</span>
              <div className="grid grid-cols-2 gap-3">
                <div className="flex flex-col gap-1">
                  <label htmlFor="qh-start" className="type-small">Start</label>
                  <input
                    id="qh-start"
                    type="time"
                    value={settings.quietHoursStart}
                    onChange={(e) => setSettings({ ...settings, quietHoursStart: e.target.value })}
                    className="min-h-[48px] rounded-[var(--radius)] border border-[var(--line)] bg-[var(--surface)] px-3 type-data"
                  />
                </div>
                <div className="flex flex-col gap-1">
                  <label htmlFor="qh-end" className="type-small">End</label>
                  <input
                    id="qh-end"
                    type="time"
                    value={settings.quietHoursEnd}
                    onChange={(e) => setSettings({ ...settings, quietHoursEnd: e.target.value })}
                    className="min-h-[48px] rounded-[var(--radius)] border border-[var(--line)] bg-[var(--surface)] px-3 type-data"
                  />
                </div>
              </div>
            </section>

            <section className="flex flex-col gap-3">
              <span className="type-label">Channels</span>
              <div className="flex items-center justify-between rounded-[var(--radius)] border border-[var(--line)] bg-[var(--surface)] px-4 py-3">
                <div>
                  <div className="type-h3">In-app</div>
                  <div className="type-small">Always on</div>
                </div>
                <ToggleSwitch checked disabled onToggle={() => {}} label="In-app alerts" />
              </div>

              <div className="flex flex-col gap-2 rounded-[var(--radius)] border border-[var(--line)] bg-[var(--surface)] p-4">
                <label htmlFor="alert-email" className="type-label">
                  Email (Amazon SES verified address)
                </label>
                <input
                  id="alert-email"
                  type="email"
                  value={settings.email}
                  onChange={(e) => setSettings({ ...settings, email: e.target.value })}
                  placeholder="name@example.com"
                  className="min-h-[48px] rounded-[var(--radius)] border border-[var(--line)] px-3 type-body"
                />
                <p className="type-small">
                  SMS in India needs DLT registration, so Foggy doesn&apos;t offer it.
                </p>
              </div>
            </section>

            <ProgressButton
              label="Save settings"
              outcomeLabel="Saved"
              onAction={() => savePatch(settings)}
            />

            {statusNote ? <p className="type-small text-[var(--ink)]">{statusNote}</p> : null}

            <Rule />

            <section className="flex items-center justify-between rounded-[var(--radius)] border border-[var(--line)] bg-[var(--surface)] px-4 py-3">
              <div className="pr-3">
                <div className="type-h3">Demo mode</div>
                <div className="type-small">
                  Renders recorded responses. Every screen says so while it is on.
                </div>
              </div>
              <ToggleSwitch
                checked={settings.demoMode}
                onToggle={handleDemoToggle}
                label="Demo mode"
              />
            </section>

            <Link
              href="/sources"
              className="flex min-h-[48px] items-center justify-between rounded-[var(--radius)] border border-[var(--line)] bg-[var(--surface)] px-4"
            >
              <span className="type-h3">Sources and freshness</span>
              <span className="material-symbols-rounded text-[var(--muted)]" aria-hidden="true">
                chevron_right
              </span>
            </Link>

            <section className="flex flex-col gap-2">
              {!confirmDelete ? (
                <button
                  type="button"
                  onClick={() => setConfirmDelete(true)}
                  className="min-h-[48px] rounded-[var(--radius)] border border-[var(--line)] bg-[var(--surface)] px-4 type-body font-semibold text-[var(--blocked)]"
                >
                  Delete everything
                </button>
              ) : (
                <div className="flex flex-col gap-2 rounded-[var(--radius)] border border-[var(--blocked)] bg-[var(--surface)] p-4">
                  <p className="type-body text-[var(--ink)]">
                    This deletes your device watches, thresholds, and saved places.
                  </p>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => setConfirmDelete(false)}
                      className="min-h-[44px] rounded-[var(--radius)] border border-[var(--line)] type-body"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        await deleteAllSettings();
                        setSettings(getDefaultSettings());
                        setConfirmDelete(false);
                        setStatusNote('All device watches and settings deleted.');
                      }}
                      className="min-h-[44px] rounded-[var(--radius)] bg-[var(--blocked)] px-4 type-body font-semibold text-white"
                    >
                      Confirm delete
                    </button>
                  </div>
                </div>
              )}
            </section>
          </div>
        </SkeletonHandoff>
      </main>
    </div>
  );
}
