'use client';

import type { ApiResult, ConnectionEvaluation } from '@foggy/types';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { ConnectionVerdictView } from '@/components/ConnectionVerdictView';
import { StateBlock } from '@/components/StateBlock';
import { evaluateConnection, getApiBase } from '@/lib/api';
import { CONNECTION_EVALUATION_DEFAULTS } from '@/lib/demoInputs';
import { formatIstDateTime } from '@/lib/forecastText';

export interface ConnectionVerdictScreenProps {
  fixtureCase: 'safe' | 'tight' | 'blocked';
}

function parseQueryInt(raw: string | null, fallback: number): number {
  if (!raw || !/^\d+$/.test(raw.trim())) {
    return fallback;
  }
  const n = Number(raw.trim());
  return Number.isInteger(n) && n >= 0 && n <= 1440 ? n : fallback;
}

/** Render S5 Connection verdict (synthetic demo) from POST /connection/evaluate. */
export function ConnectionVerdictScreen({ fixtureCase }: ConnectionVerdictScreenProps) {
  const searchParams = useSearchParams();
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<ApiResult<ConnectionEvaluation> | null>(null);
  const seqRef = useRef(0);
  const abortRef = useRef<AbortController | null>(null);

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
        train1Id: CONNECTION_EVALUATION_DEFAULTS.train1Id,
        train2Id: CONNECTION_EVALUATION_DEFAULTS.train2Id,
        serviceDate,
        interchange: CONNECTION_EVALUATION_DEFAULTS.interchange,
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
        train1Id: CONNECTION_EVALUATION_DEFAULTS.train1Id,
        train2Id: CONNECTION_EVALUATION_DEFAULTS.train2Id,
        serviceDate,
        interchange: CONNECTION_EVALUATION_DEFAULTS.interchange,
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
  }, [apiBase, serviceDate, walkMinutes, boardingBuffer, fixtureCase]);

  const payload = !loading && result?.ok ? result : null;
  const apiError = !loading && result && !result.ok ? result.error : null;
  const evaluated = payload?.source === 'synthetic fixture' && payload.verdict !== 'unknown' ? payload : null;
  const abstained = payload && payload.verdict === 'unknown' ? payload : null;

  return (
    <main className="space-y-6 py-4">
      <header className="space-y-3 border-b border-line pb-4">
        <div className="flex flex-wrap items-center gap-4">
          <Link
            href="/watch/connection/new/"
            className="inline-flex min-h-11 items-center gap-1 type-body text-ink underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
          >
            <span className="foggy-icon" aria-hidden="true">
              arrow_back
            </span>
            <span>Back to setup</span>
          </Link>
          <Link
            href="/"
            className="inline-flex min-h-11 items-center px-2 type-body text-ink underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
          >
            Today
          </Link>
        </div>
      </header>

      {!apiBase ? (
        <StateBlock
          variant="error"
          title="Connection verdict unavailable."
          body="API base URL is not configured."
        />
      ) : loading ? (
        <StateBlock
          variant="loading"
          title="Evaluating connection verdict…"
          body="Loading evaluated fixture verdict from POST /connection/evaluate."
        />
      ) : apiError ? (
        <StateBlock
          variant="error"
          title="Connection verdict unavailable."
          body={apiError.message}
          action={{ label: 'Retry', onClick: runEvaluate }}
        />
      ) : abstained ? (
        <StateBlock
          variant="partial"
          title="Connection verdict unavailable."
          body={`${abstained.verdictLine} Computed: ${formatIstDateTime(abstained.computedAt)}.`}
          action={{ label: 'Retry', onClick: runEvaluate }}
        />
      ) : evaluated ? (
        <ConnectionVerdictView evaluated={evaluated} />
      ) : null}
    </main>
  );
}
