import type { ApiResult, DeparturePreview } from '@foggy/types';
import { routeLabel } from '@/components/RouteFields';
import { FrostCard } from '@/components/winter/FrostCard';
import { PixelAlarm } from '@/components/winter/PixelDoodles';
import { formatIstDateTime, formatIstHour } from '@/lib/forecastText';

type DeparturePreviewOk = Extract<ApiResult<DeparturePreview>, { ok: true }>;

function crossesMidnight(targetIso: string, deadlineIso: string): boolean {
  return targetIso.slice(0, 10) !== deadlineIso.slice(0, 10);
}

/** Render the frosted Wake-By and Leave-By preview card with friendly arithmetic steps. */
export function DepartureResultCard({ preview }: { preview: DeparturePreviewOk }) {
  return (
    <FrostCard className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="type-small text-muted">
          {preview.dataMode === 'live' ? 'Live route' : 'Demo plan'} · {routeLabel(preview.routeSource)}
        </p>
        <PixelAlarm className="h-8 w-8" />
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div className="rounded-[var(--radius-sm)] border border-line bg-frost-tint/60 p-4">
          <p className="type-label text-accent">Leave by</p>
          <p className="type-data-display mt-1 text-[34px]">{formatIstHour(preview.leaveBy)}</p>
          <p className="type-small mt-1 text-muted">
            {crossesMidnight(preview.leaveBy, preview.deadline)
              ? `Night before · ${formatIstDateTime(preview.leaveBy)}`
              : formatIstDateTime(preview.leaveBy)}
          </p>
        </div>

        <div className="rounded-[var(--radius-sm)] border border-ember/40 bg-ember-tint/85 p-4">
          <p className="type-label text-ember-ink">Wake up by</p>
          <p className="type-data-display mt-1 text-[34px]">{formatIstHour(preview.wakeBy)}</p>
          <p className="type-small mt-1 text-muted">
            {crossesMidnight(preview.wakeBy, preview.deadline)
              ? `Night before · ${formatIstDateTime(preview.wakeBy)}`
              : formatIstDateTime(preview.wakeBy)}
          </p>
        </div>
      </div>

      <div className="space-y-1.5 rounded-[var(--radius-sm)] border border-line bg-bg/70 p-4">
        <p className="type-h3">How we worked this out</p>
        <p className="type-data-small text-ink">{preview.arithmetic[0]}</p>
        <p className="type-data-small text-ink">{preview.arithmetic[1]}</p>
      </div>

      <p className="type-small text-muted">
        The calendar file includes an alarm at your wake time. Foggy itself sends no push notifications.
      </p>
    </FrostCard>
  );
}
