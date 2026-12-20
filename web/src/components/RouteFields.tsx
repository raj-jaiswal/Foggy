import type { RouteCoordinates } from '@foggy/types';
import { pillToggleClass, winterInputClass } from './winter/PlayfulControls';

export interface RouteForm {
  routeSource: 'manual' | 'mappls' | 'osrm' | 'fixture';
  routeMinutes: string;
  coords: Record<keyof RouteCoordinates, string>;
}

export const emptyCoords = { originLat: '', originLng: '', destLat: '', destLng: '' };
const fields = [
  ['originLat', 'Origin latitude'],
  ['originLng', 'Origin longitude'],
  ['destLat', 'Destination latitude'],
  ['destLng', 'Destination longitude'],
] as const;

export function driving(source: string): source is 'osrm' | 'mappls' {
  return source === 'mappls' || source === 'osrm';
}

export function routeLabel(source: string) {
  if (source === 'mappls') return 'Mappls';
  if (source === 'osrm') return 'OSRM demo server (driving)';
  if (source === 'manual') return 'Manual entry';
  return source === 'fixture' ? 'Sample fixture' : source;
}

export function validPair(lat: string, lng: string) {
  return Boolean(lat.trim() && lng.trim()) && Math.abs(Number(lat)) <= 90 && Math.abs(Number(lng)) <= 180;
}

type RouteInput =
  | { routeSource: 'manual' | 'fixture'; routeMinutes: number }
  | ({ routeSource: 'mappls' | 'osrm' } & RouteCoordinates);

export function routeRequest(form: RouteForm): RouteInput | null {
  const { routeSource, coords } = form;
  if (!driving(routeSource)) {
    const minutes = Number(form.routeMinutes);
    if (!/^\d+$/.test(form.routeMinutes.trim()) || !Number.isSafeInteger(minutes) || minutes <= 0 || minutes > 1440) return null;
    return { routeSource, routeMinutes: minutes };
  }
  if (!validPair(coords.originLat, coords.originLng) || !validPair(coords.destLat, coords.destLng)) {
    return null;
  }
  return {
    routeSource,
    originLat: Number(coords.originLat),
    originLng: Number(coords.originLng),
    destLat: Number(coords.destLat),
    destLng: Number(coords.destLng),
  } as const;
}

export function RouteFields({
  value,
  onChange,
  estimate,
}: {
  value: RouteForm;
  onChange: (next: RouteForm) => void;
  estimate?: number;
}) {
  const automatic = driving(value.routeSource);
  const provider = value.routeSource === 'mappls' ? 'Mappls' : 'OSRM';
  return (
    <fieldset className="min-w-0 space-y-3 border-0 p-0">
      <legend className="type-label text-ink">Route source</legend>
      <div className="grid grid-cols-3 gap-2">
        {(['manual', 'mappls', 'osrm'] as const).map((source) => (
          <button
            key={source}
            type="button"
            aria-pressed={value.routeSource === source}
            onClick={() => onChange({ ...value, routeSource: source })}
            className={pillToggleClass(value.routeSource === source)}
          >
            {source === 'osrm' ? 'OSRM' : source === 'mappls' ? 'Mappls' : 'Manual'}
          </button>
        ))}
      </div>
      {automatic && (
        <>
          <p className="type-small text-muted">
            {value.routeSource === 'mappls'
              ? 'Mappls receives both coordinates for a driving estimate.'
              : 'The public OSRM demo server receives both coordinates for a driving estimate. Live traffic is excluded.'}
          </p>
          <div className="grid grid-cols-2 gap-3">
            {fields.map(([key, label]) => (
              <label key={key} className="type-small min-w-0 space-y-1">
                <span className="type-label block">{label}</span>
                <input
                  type="number"
                  step="any"
                  name={key}
                  className={winterInputClass}
                  value={value.coords[key]}
                  onChange={(e) => onChange({ ...value, coords: { ...value.coords, [key]: e.target.value } })}
                />
              </label>
            ))}
          </div>
        </>
      )}
      <label className="type-label block space-y-1">
        <span>Route estimate (min)</span>
        <input
          type="number"
          min={1}
          max={1440}
          step={1}
          inputMode="numeric"
          className={winterInputClass}
          readOnly={automatic}
          placeholder={automatic ? `From ${provider}` : 'e.g. 26'}
          value={automatic ? estimate ?? '' : value.routeMinutes}
          onChange={(e) => onChange({ ...value, routeSource: 'manual', routeMinutes: e.target.value })}
        />
      </label>
    </fieldset>
  );
}
