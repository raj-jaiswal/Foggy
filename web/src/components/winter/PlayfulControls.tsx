export const btnPrimaryClass =
  'inline-flex min-h-11 items-center justify-center gap-2 rounded-[var(--radius-sm)] border border-ink/20 bg-accent px-5 py-2.5 text-[15px] leading-6 font-semibold text-white shadow-[var(--shadow-tactile)] transition-all duration-[var(--dur-1)] hover:bg-accent-soft active:translate-y-px disabled:pointer-events-none disabled:border-line disabled:bg-accent-tint disabled:text-muted disabled:shadow-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent';

export const btnSecondaryClass =
  'inline-flex min-h-11 items-center justify-center gap-2 rounded-[var(--radius-sm)] border border-line bg-white/90 px-4 py-2 text-[13.5px] leading-5 font-semibold text-ink shadow-[0_2px_0_rgba(12,26,52,0.08)] transition-all duration-[var(--dur-1)] hover:border-accent-soft hover:bg-white active:translate-y-px disabled:pointer-events-none disabled:opacity-55 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent';

export const btnDangerClass =
  'inline-flex min-h-11 items-center justify-center gap-2 rounded-[var(--radius-sm)] border border-blocked/40 bg-blocked px-4 py-2 text-[13.5px] leading-5 font-semibold text-white shadow-[var(--shadow-tactile)] transition-all duration-[var(--dur-1)] hover:opacity-90 active:translate-y-px disabled:pointer-events-none disabled:border-line disabled:bg-accent-tint disabled:text-muted disabled:shadow-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blocked';

export const winterInputClass =
  'min-h-11 w-full min-w-0 rounded-[var(--radius-sm)] border border-line bg-white/95 px-3.5 py-2 type-data text-ink shadow-inner transition-colors focus:border-accent focus:bg-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent';

export function pillToggleClass(selected: boolean): string {
  return `inline-flex min-h-11 items-center justify-center gap-1.5 rounded-[var(--radius-sm)] border px-4 py-2 text-[13.5px] leading-5 font-semibold transition-all duration-[var(--dur-1)] active:translate-y-px focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent ${
    selected
      ? 'border-accent bg-accent text-white shadow-[var(--shadow-tactile)]'
      : 'border-line bg-white/85 text-ink hover:border-accent-soft hover:bg-frost-tint/60'
  }`;
}
