'use client';

import { ShareAction } from '@/components/ShareAction';

import type { ApiResult, ConnectionEvaluation } from '@foggy/types';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { ConnectionVerdictView } from '@/components/ConnectionVerdictView';
import { StateBlock } from '@/components/StateBlock';
import { btnSecondaryClass } from '@/components/winter/PlayfulControls';
import { pageContainerClass, WinterHeroShell } from '@/components/winter/WinterHeroShell';
import { evaluateConnection, getApiBase } from '@/lib/api';
import { CONNECTION_EVALUATION_DEFAULTS } from '@/lib/demoInputs';
import { formatIstDateTime } from '@/lib/forecastText';

export interface ConnectionVerdictScreenProps {
  fixtureCase: 'safe' | 'tight' | 'blocked';
}

function parseQueryInt(raw: string | null, fallback: number): number {
  if (!raw || !/^\d+$/.test(raw.trim())) return fallback;
  const n = Number(raw.trim());
  return Number.isInteger(n) && n >= 0 && n <= 1440 ? n : fallback;
}

/** Render Connection verdict (sample demo) from POST /connection/evaluate. */
export function ConnectionVerdictScreen({ fixtureCase }: ConnectionVerdictScreenProps) {
  const searchParams = useSearchParams();
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<ApiResult<ConnectionEvaluation> | null>(null);
  const seqRef = useRef(0);
  const abortRef = useRef<AbortController | null>(null);

  const train1Id = searchParams.get('train1Id') ?? CONNECTION_EVALUATION_DEFAULTS.train1Id;
  const train2Id = searchParams.get('train2Id') ?? CONNECTION_EVALUATION_DEFAULTS.train2Id;
  const interchange = searchParams.get('interchange') ?? CONNECTION_EVALUATION_DEFAULTS.interchange;
  const serviceDate =
    searchParams.get('serviceDate') ?? CONNECTION_EVALUATION_DEFAULTS.serviceDate;
  const walkMinutes = parseQueryInt(
    searchParams.get('walkMinutes'),
    CONNECTION_EVALUATION_DEFAULTS.walkMinutes,
  );
  const boardingBuffer = parseQueryInt(
    searchParams.get('boardingBuffer'),
    CONNECTION_EVALUATION_DEFAULTS.boardingBuffer,
  );

  const apiBase = getApiBase();

  const runEvaluate = () => {
    if (!apiBase) {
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
        train1Id,
        train2Id,
        serviceDate,
        interchange,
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
  };

  useEffect(() => {
    if (!apiBase) {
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
        train1Id,
        train2Id,
        serviceDate,
        interchange,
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
  }, [apiBase, train1Id, train2Id, interchange, serviceDate, walkMinutes, boardingBuffer, fixtureCase]);

  const payload = !loading && result?.ok ? result : null;
  const apiError = !loading && result && !result.ok ? result.error : null;
  const evaluated = payload?.source === 'synthetic fixture' && payload.verdict !== 'unknown' ? payload : null;
  const abstained = payload && payload.verdict === 'unknown' ? payload : null;

  return (
    <main className="w-full">
      <WinterHeroShell variant="compact">
        <div className="flex flex-wrap items-center gap-3">
          <Link href="/watch/connection/new/" className={btnSecondaryClass}>
            <span className="foggy-icon" aria-hidden="true">arrow_back</span>
            <span>Back to setup</span>
          </Link>
          <Link href="/" className={btnSecondaryClass}>Today</Link>
        </div>
      </WinterHeroShell>

      <div className={`${pageContainerClass} py-10`}>
        {!apiBase ? (
          <StateBlock
            variant="error"
            title="Connection verdict unavailable"
            body="Connect to the Foggy server to check this connection."
          />
        ) : loading ? (
          <StateBlock
            variant="loading"
            title="Checking your transfer…"
            body="Evaluating arrival times and walking allowances."
          />
        ) : apiError ? (
          <StateBlock
            variant="error"
            title="Connection verdict unavailable"
            body={apiError.message}
            action={{ label: 'Try again', onClick: runEvaluate }}
          />
        ) : abstained ? (
          <StateBlock
            variant="partial"
            title="Connection verdict unavailable"
            body={`${abstained.verdictLine} Checked ${formatIstDateTime(abstained.computedAt)}.`}
            action={{ label: 'Try again', onClick: runEvaluate }}
          />
        ) : evaluated ? (
          <>
            <ConnectionVerdictView evaluated={evaluated} />
            <ShareAction key={JSON.stringify([train1Id,train2Id,serviceDate,interchange,walkMinutes,boardingBuffer,fixtureCase])}
              setup={{train1Id,train2Id,serviceDate,interchange,walkMinutes,boardingBuffer,fixtureCase}} />
          </>
        ) : null}
      </div>
    </main>
  );
}
