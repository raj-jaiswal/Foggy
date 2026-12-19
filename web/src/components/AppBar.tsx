'use client';

import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { PixelFogMascot } from '@/components/winter/PixelDoodles';
import { PLACE_OPTIONS } from '@/lib/fixtures';
import { placeQuery, registerPlace, resolvePlace, searchPlaces, stationHref, type Place } from '@/lib/place';

export interface AppBarProps {
  placeLabel: string;
  onSelectPlace?: (placeLabel: string) => void;
}

/** Render the top bar with Foggy mascot, floating overlay place picker, and navigation. */
export function AppBar({ placeLabel, onSelectPlace }: AppBarProps) {
  const place = resolvePlace(placeLabel);
  const [open, setOpen] = useState(false);
  const pickerRef = useRef<HTMLDivElement>(null);
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<Place[]>([]);
  const [searching, setSearching] = useState(false);
  const [searched, setSearched] = useState(false);
  const [locationNote, setLocationNote] = useState('');

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: PointerEvent) => {
      if (pickerRef.current && !pickerRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  const handleSelect = (label: string) => {
    setOpen(false);
    setQuery('');
    setResults([]);
    setSearched(false);
    setLocationNote('');
    if (onSelectPlace) onSelectPlace(label);
  };

  async function runSearch(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSearching(true);
    setSearched(false);
    try {
      const found = await searchPlaces(query);
      setResults(found);
      setSearched(true);
    } finally {
      setSearching(false);
    }
  }

  function choosePlace(place: Place) {
    registerPlace(place);
    handleSelect(place.label);
  }

  function locateMe() {
    setLocationNote('');
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      setLocationNote('Location unavailable. Search instead.');
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (position) => {
        choosePlace({
          label: 'My location',
          lat: position.coords.latitude,
          lng: position.coords.longitude,
          cpcbCity: '',
        });
      },
      () => setLocationNote('Location unavailable. Search instead.'),
      { timeout: 10000 },
    );
  }

  return (
    <header className="relative z-40 py-1">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <Link
            href={`/?${placeQuery(place)}`}
            className="inline-flex min-h-11 items-center gap-2.5 rounded-xl border border-white/80 bg-white/80 px-3.5 py-1.5 shadow-sm backdrop-blur-md transition-transform hover:-translate-y-0.5 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
          >
            <PixelFogMascot className="h-7 w-7" />
            <span className="font-[family-name:var(--font-display)] text-sm font-bold tracking-tight text-ink">
              Foggy
            </span>
          </Link>

          <div ref={pickerRef} className="relative">
            <button
              type="button"
              onClick={() => setOpen((prev) => !prev)}
              aria-expanded={open}
              aria-haspopup="listbox"
              aria-label={`Selected place: ${placeLabel}. Open place picker`}
              className="inline-flex min-h-11 min-w-11 items-center gap-1.5 rounded-xl border border-white/80 bg-white/80 px-3.5 text-left text-ink shadow-sm backdrop-blur-md transition-colors hover:bg-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
            >
              <span className="foggy-icon text-accent" aria-hidden="true">
                location_on
              </span>
              <span className="type-h3">{placeLabel}</span>
              <span className="foggy-icon text-ink" aria-hidden="true">
                {open ? 'expand_less' : 'expand_more'}
              </span>
            </button>

            {open ? (
              <div
                role="listbox"
                aria-label="Places"
                className="absolute left-0 top-full z-50 mt-2 w-72 rounded-[var(--radius-card)] border border-line bg-white/95 p-1.5 shadow-xl backdrop-blur-md"
              >
                <form onSubmit={runSearch} className="flex items-center gap-1.5 p-1">
                  <input
                    type="search"
                    value={query}
                    onChange={(event) => setQuery(event.target.value)}
                    placeholder="Search any place in India"
                    aria-label="Search for a place in India"
                    className="min-h-11 min-w-0 flex-1 rounded-[var(--radius-sm)] border border-line bg-white px-3 type-small text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                  />
                  <button
                    type="submit"
                    disabled={searching}
                    className="min-h-11 shrink-0 rounded-[var(--radius-sm)] bg-accent px-3 type-small font-semibold text-white disabled:opacity-60"
                  >
                    {searching ? 'Searching' : 'Search'}
                  </button>
                </form>

                {results.length > 0 ? (
                  <div className="border-t border-line pb-1">
                    {results.map((result) => (
                      <button
                        key={`${result.label}-${result.lat}-${result.lng}`}
                        type="button"
                        role="option"
                        aria-selected={result.label === placeLabel}
                        onClick={() => choosePlace(result)}
                        className="flex min-h-11 w-full items-center rounded-[var(--radius-sm)] px-3 text-left type-body text-text transition-colors hover:bg-bg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                      >
                        {result.label}
                      </button>
                    ))}
                  </div>
                ) : null}

                {searched && results.length === 0 ? (
                  <p className="border-t border-line px-3 py-2 type-small text-muted">No place found.</p>
                ) : null}

                <button
                  type="button"
                  onClick={locateMe}
                  className="flex min-h-11 w-full items-center gap-2 rounded-[var(--radius-sm)] px-3 text-left type-small font-semibold text-ink transition-colors hover:bg-bg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                >
                  <span aria-hidden="true" className="foggy-icon text-accent">
                    my_location
                  </span>
                  Use my location
                </button>
                {locationNote ? <p className="px-3 pb-2 type-small text-muted">{locationNote}</p> : null}

                <div className="border-t border-line pt-1">
                {PLACE_OPTIONS.map((option) => {
                  const selected = option.label === placeLabel;
                  return (
                    <button
                      key={option.label}
                      type="button"
                      role="option"
                      aria-selected={selected}
                      onClick={() => handleSelect(option.label)}
                      className={`flex min-h-11 w-full items-center justify-between rounded-[var(--radius-sm)] px-3 text-left transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent ${
                        selected ? 'bg-frost-tint font-semibold text-ink' : 'text-text hover:bg-bg'
                      }`}
                    >
                      <span className="type-body">{option.label}</span>
                      {selected ? (
                        <span className="foggy-icon text-accent" aria-hidden="true">
                          check
                        </span>
                      ) : null}
                    </button>
                  );
                })}
                </div>
              </div>
            ) : null}
          </div>
        </div>

        <nav aria-label="Primary" className="flex items-center gap-2">
          <Link
            href={stationHref(place)}
            className="inline-flex min-h-11 items-center rounded-xl border border-white/80 bg-white/75 px-4 type-small font-semibold text-ink backdrop-blur-md transition-colors hover:bg-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
          >
            Air stations
          </Link>
          <Link
            href={`/settings/?${placeQuery(place)}`}
            className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-white/80 bg-white/75 px-4 type-small font-semibold text-ink backdrop-blur-md transition-colors hover:bg-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
          >
            <span aria-hidden="true" className="foggy-icon text-accent">
              settings
            </span>
            <span>Settings</span>
          </Link>
        </nav>
      </div>
    </header>
  );
}
