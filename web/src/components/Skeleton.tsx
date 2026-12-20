/** Render a static frosted skeleton matching the winter Today dispatch geometry (no spinners). */
export function Skeleton() {
  return (
    <section aria-busy="true" aria-label="Loading today dispatch" className="space-y-6">
      <div className="frost-glass space-y-4 rounded-[var(--radius-card)] p-5 sm:p-7">
        <div className="space-y-3">
          <div className="h-4 w-32 rounded-[var(--radius-sm)] bg-skel" />
          <div className="h-10 w-4/5 rounded-[var(--radius-sm)] bg-skel" />
          <div className="h-5 w-11/12 rounded-[var(--radius-sm)] bg-skel" />
        </div>
        <div className="flex flex-col gap-3 pt-1 sm:flex-row sm:items-center">
          <div className="h-12 w-full rounded-[var(--radius-sm)] bg-skel sm:w-56" />
          <div className="h-11 w-32 rounded-[var(--radius-sm)] bg-skel" />
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        {[0, 1, 2].map((key) => (
          <div key={key} className="frost-glass space-y-2 rounded-[var(--radius-card)] p-4">
            <div className="h-3.5 w-20 rounded-[var(--radius-sm)] bg-skel" />
            <div className="h-6 w-28 rounded-[var(--radius-sm)] bg-skel" />
            <div className="h-3.5 w-36 rounded-[var(--radius-sm)] bg-skel" />
          </div>
        ))}
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="frost-glass space-y-3 rounded-[var(--radius-card)] p-5 lg:col-span-7">
          <div className="h-4 w-40 rounded-[var(--radius-sm)] bg-skel" />
          <div className="h-44 w-full rounded-[var(--radius-sm)] bg-skel" />
        </div>

        <div className="space-y-3 lg:col-span-5">
          <div className="h-4 w-28 rounded-[var(--radius-sm)] bg-skel" />
          {[0, 1, 2].map((key) => (
            <div key={key} className="frost-glass flex h-20 items-center justify-between rounded-[var(--radius-card)] px-4">
              <div className="space-y-2">
                <div className="h-4 w-40 rounded-[var(--radius-sm)] bg-skel" />
                <div className="h-3.5 w-28 rounded-[var(--radius-sm)] bg-skel" />
              </div>
              <div className="h-5 w-14 rounded-[var(--radius-sm)] bg-skel" />
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
