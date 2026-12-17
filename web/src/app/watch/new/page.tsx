'use client';

import Link from 'next/link';
import React from 'react';
import { AppBar } from '@/components/AppBar';
import { StateBlock } from '@/components/StateBlock';
import { getDemoMode } from '@/lib/device';
import { useDebugState } from '@/lib/motion';

export default function NewWatchForkPage() {
  const debugState = useDebugState();

  return (
    <div className="flex min-h-screen flex-col pb-8">
      <AppBar title="New watch" backHref="/" demoMode={getDemoMode()} />

      <main className="flex flex-1 flex-col gap-4 px-4 pt-6">
        {debugState ? (
          <StateBlock
            variant={debugState}
            title="Choose a question"
            body="Select one of the three morning checks below."
          />
        ) : null}

        <h1 className="type-h1">What do you need to check?</h1>

        <div className="divide-y divide-[var(--line)] rounded-[var(--radius)] border border-[var(--line)] bg-[var(--surface)]">
          <Link
            href="/watch/connection/new"
            className="flex min-h-[72px] items-center justify-between px-4 py-3 active:bg-[var(--skel)]"
          >
            <div className="flex flex-col gap-1">
              <span className="type-h3">Am I going to miss my connection?</span>
              <span className="type-body">Two trains, one change, one answer.</span>
            </div>
            <span className="material-symbols-rounded text-[var(--muted)]" aria-hidden="true">
              chevron_right
            </span>
          </Link>

          <Link
            href="/watch/departure/new"
            className="flex min-h-[72px] items-center justify-between px-4 py-3 active:bg-[var(--skel)]"
          >
            <div className="flex flex-col gap-1">
              <span className="type-h3">What time do I leave?</span>
              <span className="type-body">A deadline, a place, a wake time you can trust.</span>
            </div>
            <span className="material-symbols-rounded text-[var(--muted)]" aria-hidden="true">
              chevron_right
            </span>
          </Link>

          <Link
            href="/air/window"
            className="flex min-h-[72px] items-center justify-between px-4 py-3 active:bg-[var(--skel)]"
          >
            <div className="flex flex-col gap-1">
              <span className="type-h3">When is the air okay?</span>
              <span className="type-body">The cleanest ninety minutes near you today.</span>
            </div>
            <span className="material-symbols-rounded text-[var(--muted)]" aria-hidden="true">
              chevron_right
            </span>
          </Link>
        </div>
      </main>
    </div>
  );
}
