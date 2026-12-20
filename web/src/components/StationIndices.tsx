import { formatIstDateTime } from '@/lib/forecastText';
import type { StationSnapshot } from '@foggy/types';

type Props = { station: Pick<StationSnapshot, 'pollutants'>; synthetic?: boolean };

export function StationIndices({ station, synthetic }: Props) {
  return (
    <p className="type-small text-muted">
      Sub-indices &middot; {station.pollutants.map(p =>
        `${p.name} ${synthetic ? p.value : p.subIndex ?? '—'}`).join(' · ')}
    </p>
  );
}

export function StationTable({ station, synthetic }: Props) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-left">
        <caption className="type-small pb-3 text-left">
          {synthetic ? 'Synthetic CPCB sub-indices' :
            'CPCB scale. A dash means there is no verified index for that reading.'}
        </caption>
        <thead>
          <tr className="type-small text-muted">
            {['Pollutant', 'Concentration', 'Sub-index', 'Band'].map(label => (
              <th key={label} scope="col" className="pr-2">{label}</th>
            ))}
          </tr>
        </thead>
        <tbody className="type-small">
          {station.pollutants.map(p => (
            <tr key={p.name} className="border-t border-line">
              <th scope="row" className="py-3 pr-2 font-medium">{p.name}</th>
              <td className="pr-2">
                {synthetic ? '—' : (
                  <>
                    {Number(p.value.toFixed(3))} {p.unit}
                    <div className="text-muted">
                      {p.hours ? `Mean: ${p.hours} of ${p.requiredHours} hours` : p.unit ? 'Latest' : `Reported mean, range ${p.min}–${p.max}`}
                      {p.hours && p.time ? <div>Last hour ended {formatIstDateTime(p.time)}</div> : null}
                    </div>
                  </>
                )}
              </td>
              <td className="type-data pr-2">{synthetic ? p.value : p.subIndex ?? '—'}</td>
              <td>{p.band ?? '—'}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
