/** Render a static layout skeleton matching the editorial Today dispatch geometry. */
export function Skeleton() {
  return (
    <section aria-busy="true" aria-label="Loading today dispatch" className="space-y-6">
      <div className="space-y-4 border-b border-line pb-6">
        <div className="space-y-3">
          <div className="h-4 w-32 rounded-[var(--radius-sm)] bg-skel" />
          <div className="h-10 w-4/5 rounded-[var(--radius-sm)] bg-skel" />
          <div className="h-5 w-11/12 rounded-[var(--radius-sm)] bg-skel" />
        </div>
        <div className="flex flex-col gap-3 pt-1 sm:flex-row sm:items-center">
          <div className="h-12 w-full rounded-[var(--radius-card)] bg-skel sm:w-64" />
          <div className="h-11 w-32 rounded-[var(--radius-sm)] bg-skel" />
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 border-b border-line pb-6 sm:grid-cols-3">
        <div className="space-y-1">
          <div className="h-4 w-20 rounded-[var(--radius-sm)] bg-skel" />
          <div className="h-6 w-28 rounded-[var(--radius-sm)] bg-skel" />
          <div className="h-4 w-36 rounded-[var(--radius-sm)] bg-skel" />
        </div>
        <div className="space-y-1">
          <div className="h-4 w-20 rounded-[var(--radius-sm)] bg-skel" />
          <div className="h-6 w-24 rounded-[var(--radius-sm)] bg-skel" />
          <div className="h-4 w-36 rounded-[var(--radius-sm)] bg-skel" />
        </div>
        <div className="space-y-1">
          <div className="h-4 w-20 rounded-[var(--radius-sm)] bg-skel" />
          <div className="h-6 w-24 rounded-[var(--radius-sm)] bg-skel" />
          <div className="h-4 w-36 rounded-[var(--radius-sm)] bg-skel" />
        </div>
      </div>

      <div className="grid grid-cols-1 gap-8 lg:grid-cols-12">
        <div className="space-y-3 lg:col-span-7">
          <div className="h-4 w-40 rounded-[var(--radius-sm)] bg-skel" />
          <div className="h-44 w-full rounded-[var(--radius-sm)] bg-skel" />
        </div>

        <div className="space-y-3 lg:col-span-5">
          <div className="h-4 w-28 rounded-[var(--radius-sm)] bg-skel" />
          <div className="border-t border-line">
            <div className="flex h-16 items-center justify-between border-b border-line">
              <div className="h-5 w-40 rounded-[var(--radius-sm)] bg-skel" />
              <div className="h-5 w-14 rounded-[var(--radius-sm)] bg-skel" />
            </div>
            <div className="flex h-16 items-center justify-between border-b border-line">
              <div className="h-5 w-44 rounded-[var(--radius-sm)] bg-skel" />
              <div className="h-5 w-14 rounded-[var(--radius-sm)] bg-skel" />
            </div>
            <div className="flex h-16 items-center justify-between border-b border-line">
              <div className="h-5 w-36 rounded-[var(--radius-sm)] bg-skel" />
              <div className="h-5 w-14 rounded-[var(--radius-sm)] bg-skel" />
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
