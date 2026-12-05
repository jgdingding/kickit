export function PageSkeleton() {
  return (
    <div className="mx-auto w-full max-w-6xl animate-pulse px-4 py-8 sm:px-6">
      <div className="h-8 w-56 rounded-lg bg-ink-200/70" />
      <div className="mt-3 h-4 w-80 max-w-full rounded bg-ink-200/50" />
      <div className="mt-8 grid gap-4 sm:grid-cols-2">
        <div className="h-40 rounded-2xl bg-ink-200/50" />
        <div className="h-40 rounded-2xl bg-ink-200/50" />
      </div>
    </div>
  );
}
