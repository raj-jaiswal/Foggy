'use client';

import { Icon } from '@/components/Icon';
import { ShareAction } from '@/components/ShareAction';

import type { ConnectionWatch, StorageMode } from '@foggy/types';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { ConnectionVerdictView } from '@/components/ConnectionVerdictView';
import { LiveVerdict } from '@/components/LiveConnectionScreen';
import { StateBlock } from '@/components/StateBlock';
import { WatchHistory } from '@/components/WatchHistory';
import { WatchRecheck } from '@/components/WatchRecheck';
import { Skeleton } from '@/components/Skeleton';
import { btnSecondaryClass } from '@/components/winter/PlayfulControls';
import { pageContainerClass, WinterHeroShell } from '@/components/winter/WinterHeroShell';
import { getApiBase } from '@/lib/api';
import { describeWatchError, getWatch } from '@/lib/watchApi';

/** Render one saved Connection watch snapshot without reevaluating. */
export function SavedWatchScreen() {
  const searchParams = useSearchParams();
  const id = searchParams.get('id')?.trim() ?? '';

  const [loading, setLoading] = useState(false);
  const [errorState, setErrorState] = useState<{ status: number; message: string } | null>(null);
  const [watch, setWatch] = useState<ConnectionWatch | null>(null);
  const [storageMode, setStorageMode] = useState<StorageMode | null>(null);
  const seqRef = useRef(0);
  const abortRef = useRef<AbortController | null>(null);

  const apiBase = getApiBase();

  const loadSavedWatch = () => {
    if (!apiBase || !id) {
      setLoading(false);
      setWatch(null);
      setErrorState(null);
      return;
    }

    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    const seq = ++seqRef.current;

    setLoading(true);
    setWatch(null);
    setErrorState(null);

    getWatch(id, controller.signal).then((outcome) => {
      if (controller.signal.aborted || seq !== seqRef.current) return;
      setLoading(false);
      if (outcome.response.ok) {
        if (outcome.response.watch.kind !== 'connection') {
          setErrorState({
            status: 400,
            message: 'This watch is a departure wake card, not a connection watch.',
          });
          return;
        }
        setWatch(outcome.response.watch);
        setStorageMode(outcome.response.storageMode);
        return;
      }
      setErrorState({
        status: outcome.status,
        message: describeWatchError(
          outcome.status,
          outcome.response.error.code,
          outcome.response.error.message,
        ),
      });
    });
  };

  useEffect(() => {
    if (!apiBase || !id) {
      setLoading(false);
      setWatch(null);
      setErrorState(null);
      return;
    }

    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    const seq = ++seqRef.current;

    setLoading(true);
    setWatch(null);
    setErrorState(null);

    getWatch(id, controller.signal).then((outcome) => {
      if (controller.signal.aborted || seq !== seqRef.current) return;
      setLoading(false);
      if (outcome.response.ok) {
        if (outcome.response.watch.kind !== 'connection') {
          setErrorState({
            status: 400,
            message: 'This watch is a departure wake card, not a connection watch.',
          });
          return;
        }
        setWatch(outcome.response.watch);
        setStorageMode(outcome.response.storageMode);
        return;
      }
      setErrorState({
        status: outcome.status,
        message: describeWatchError(
          outcome.status,
          outcome.response.error.code,
          outcome.response.error.message,
        ),
      });
    });

    return () => controller.abort();
  }, [apiBase, id]);

  return (
    <main className="w-full">
      <WinterHeroShell variant="compact">
        <div className="flex flex-wrap items-center gap-3">
          <Link href="/#saved-watches" className={btnSecondaryClass}>
            <Icon name="back" />
            <span>Back to Saved watches</span>
          </Link>
          <Link href="/watch/connection/new/" className={btnSecondaryClass}>
            New connection watch
          </Link>
        </div>
      </WinterHeroShell>

      <div className={`${pageContainerClass} py-10`}>
        {!id ? (
          <StateBlock
            variant="error"
            title="This watch isn't saved on this device."
            body="No watch ID was provided."
            action={{ label: 'Back to Today', href: '/' }}
          />
        ) : !apiBase ? (
          <StateBlock
            variant="error"
            title="Saved watch unavailable"
            body="Connect to the Foggy server to open saved watches."
          />
        ) : loading ? (
          <Skeleton />
        ) : errorState ? (
          <StateBlock
            variant="error"
            title={
              errorState.status === 404
                ? "This watch isn't saved on this device."
                : 'Could not open saved watch.'
            }
            body={errorState.message}
            action={
              errorState.status === 404
                ? { label: 'Back to Today', href: '/' }
                : { label: 'Try again', onClick: loadSavedWatch }
            }
          />
        ) : watch ? (
          <div className="space-y-8">
            <Link
              href={`/watch/alternatives/?id=${encodeURIComponent(watch.id)}`}
              className={btnSecondaryClass}
            >
              {watch.verdict.source === 'railradar' ? 'Switch onward train' : 'View synthetic alternatives'}
            </Link>
            <ShareAction key={watch.id} watchId={watch.id} />
            <WatchRecheck watch={watch} update={(next) => { if (next.kind === 'connection') setWatch(next); }} />
            <WatchHistory entries={watch.history} />
            {watch.verdict.source === 'railradar' ? (
              <LiveVerdict result={watch.verdict} />
            ) : (
              <ConnectionVerdictView
                evaluated={watch.verdict}
                showFixtureCase={!watch.history?.some((entry) => entry.action === 'switch')}
                savedAt={watch.createdAt}
                storageMode={storageMode ?? undefined}
              />
            )}
          </div>
        ) : null}
      </div>
    </main>
  );
}
