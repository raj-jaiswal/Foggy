import Link from 'next/link';
import { PixelFogMascot, PixelLantern, PixelSnowflake } from '@/components/winter/PixelDoodles';
import { btnSecondaryClass } from '@/components/winter/PlayfulControls';

export type StateVariant = 'loading' | 'empty' | 'stale' | 'partial' | 'error';

export interface StateBlockAction {
  label: string;
  href?: string;
  onClick?: () => void;
}

export interface StateBlockProps {
  variant: StateVariant;
  title: string;
  body: string;
  action?: StateBlockAction;
}

const VARIANT_META: Record<
  StateVariant,
  { surfaceClass: string; icon: 'mascot' | 'lantern' | 'flake' }
> = {
  loading: { surfaceClass: 'frost-glass border-white/85', icon: 'flake' },
  empty: { surfaceClass: 'frost-glass border-white/85', icon: 'mascot' },
  stale: { surfaceClass: 'bg-ember-tint/90 border-ember/45', icon: 'lantern' },
  partial: { surfaceClass: 'bg-ember-tint/90 border-ember/45', icon: 'lantern' },
  error: { surfaceClass: 'bg-blocked-tint/90 border-blocked/35', icon: 'lantern' },
};

/** Render a friendly state block without status pills. */
export function StateBlock({ variant, title, body, action }: StateBlockProps) {
  const meta = VARIANT_META[variant];
  const isEmpty = variant === 'empty';

  return (
    <section
      aria-live={variant === 'error' ? 'assertive' : 'polite'}
      className={`rounded-[var(--radius-card)] border p-6 shadow-[var(--shadow-one)] backdrop-blur-md sm:p-8 ${meta.surfaceClass}`}
    >
      <div
        className={`flex gap-4 ${
          isEmpty ? 'flex-col items-center text-center' : 'flex-row items-start text-left'
        }`}
      >
        <div className="shrink-0">
          {meta.icon === 'mascot' ? (
            <PixelFogMascot className="h-11 w-11" />
          ) : meta.icon === 'lantern' ? (
            <PixelLantern className="h-9 w-9" />
          ) : (
            <span className="inline-flex h-9 w-9 items-center justify-center rounded-xl bg-sky/70">
              <PixelSnowflake className="h-5 w-5" />
            </span>
          )}
        </div>

        <div className={`min-w-0 ${isEmpty ? 'max-w-md space-y-1.5' : 'flex-1 space-y-1'}`}>
          <h2 className="type-h3">{title}</h2>
          <p className="type-small text-muted">{body}</p>
        </div>
      </div>

      {action ? (
        <div className={`mt-5 ${isEmpty ? 'flex justify-center' : ''}`}>
          {action.href ? (
            <Link href={action.href} className={btnSecondaryClass}>
              {action.label}
            </Link>
          ) : (
            <button type="button" onClick={action.onClick} className={btnSecondaryClass}>
              {action.label}
            </button>
          )}
        </div>
      ) : null}
    </section>
  );
}
