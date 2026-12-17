import Link from 'next/link';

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

const VARIANT_META: Record<StateVariant, { label: string; dotClass: string; surfaceClass: string }> = {
  loading: {
    label: 'Loading',
    dotClass: 'bg-muted',
    surfaceClass: 'bg-surface border-line',
  },
  empty: {
    label: 'No watches yet',
    dotClass: 'bg-muted',
    surfaceClass: 'bg-surface border-line',
  },
  stale: {
    label: 'Stale data',
    dotClass: 'bg-accent-soft',
    surfaceClass: 'bg-accent-tint border-line',
  },
  partial: {
    label: 'Partial data',
    dotClass: 'bg-accent-soft',
    surfaceClass: 'bg-accent-tint border-line',
  },
  error: {
    label: 'Source error',
    dotClass: 'bg-blocked',
    surfaceClass: 'bg-surface border-line',
  },
};

/** Render a designed state block for loading, empty, stale, partial, or error states. */
export function StateBlock({ variant, title, body, action }: StateBlockProps) {
  const meta = VARIANT_META[variant];
  const isEmpty = variant === 'empty';

  return (
    <section
      aria-live={variant === 'error' ? 'assertive' : 'polite'}
      className={`rounded-[var(--radius-card)] border p-4 ${meta.surfaceClass}`}
    >
      {!isEmpty ? (
        <div className="mb-1 flex items-center gap-2">
          <span className={`inline-block h-2 w-2 rounded-full ${meta.dotClass}`} aria-hidden="true" />
          <span className="type-label">{meta.label}</span>
        </div>
      ) : null}

      <h2 className={`type-h3 ${isEmpty ? 'text-center' : 'text-left'}`}>{title}</h2>
      <p className={`type-small mt-1 text-muted ${isEmpty ? 'text-center' : 'text-left'}`}>{body}</p>

      {action ? (
        <div className="mt-3">
          {action.href ? (
            <Link
              href={action.href}
              className="inline-flex min-h-11 items-center justify-center rounded-[var(--radius-sm)] border border-line bg-surface px-4 type-body font-medium text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
            >
              {action.label}
            </Link>
          ) : (
            <button
              type="button"
              onClick={action.onClick}
              className="inline-flex min-h-11 items-center justify-center rounded-[var(--radius-sm)] border border-line bg-surface px-4 type-body font-medium text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
            >
              {action.label}
            </button>
          )}
        </div>
      ) : null}
    </section>
  );
}
