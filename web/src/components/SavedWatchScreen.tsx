'use client';

import type { ConnectionWatch, StorageMode } from '@foggy/types';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { ConnectionVerdictView } from '@/components/ConnectionVerdictView';
import { WatchRecheck } from '@/components/WatchRecheck';
import { LiveVerdict } from '@/components/LiveConnectionScreen';
import { StateBlock } from '@/components/StateBlock';
import { getApiBase } from '@/lib/api';
import { describeWatchError, getWatch } from '@/lib/watchApi';

/** Render one saved Connection watch snapshot from GET /watches/{id} without reevaluating. */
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
      if (controller.signal.aborted || seq !== seqRef.current) {
        return;
      }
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
      if (controller.signal.aborted || seq !== seqRef.current) {
        return;
      }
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
    <main className="space-y-6 py-4">
      <header className="space-y-3 border-b border-line pb-4">
        <div className="flex flex-wrap items-center gap-4">
          <Link
            href="/#saved-watches"
            className="inline-flex min-h-11 items-center gap-1 type-body text-ink underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
          >
            <span className="foggy-icon" aria-hidden="true">
              arrow_back
            </span>
            <span>Back to Saved watches</span>
          </Link>
          <Link
            href="/watch/connection/new/"
            className="inline-flex min-h-11 items-center px-2 type-body text-ink underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
          >
            S4 setup
          </Link>
        </div>
      </header>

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
          title="Saved watch unavailable."
          body="API base URL is not configured."
        />
      ) : loading ? (
        <StateBlock
          variant="loading"
          title="Loading saved watch…"
          body="Reading the stored snapshot for this device."
        />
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
              : { label: 'Retry', onClick: loadSavedWatch }
          }
        />
      ) : watch ? (
        <>
          <Link href={`/watch/alternatives/?id=${encodeURIComponent(watch.id)}`}
            className="type-body inline-flex min-h-11 items-center underline underline-offset-4">
            {watch.verdict.source === 'railradar' ? 'Switch onward train' : 'View synthetic alternatives'}
          </Link>
          <WatchRecheck watch={watch} update={next => { if (next.kind === 'connection') setWatch(next); }} />
          {watch.verdict.source === 'railradar' ? <LiveVerdict result={watch.verdict} /> : <ConnectionVerdictView
            evaluated={watch.verdict}
            showFixtureCase={!watch.history?.some(entry => entry.action === 'switch')}
            savedAt={watch.createdAt}
            storageMode={storageMode ?? undefined}
          />}
        </>
      ) : null}
    </main>
  );
}
