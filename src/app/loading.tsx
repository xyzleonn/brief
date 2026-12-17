export default function Loading() {
  return (
    <div className="mx-auto max-w-3xl space-y-6 px-4 py-10 sm:px-6 md:px-10">
      <div className="space-y-2 border-b border-[var(--border-hairline)] pb-5">
        <div className="h-3 w-28 animate-pulse rounded bg-[var(--bg-subtle)]" />
        <div className="h-8 w-56 animate-pulse rounded bg-[var(--bg-subtle)]" />
      </div>
      <div className="space-y-4">
        {[0, 1, 2, 3].map((idx) => (
          <div
            key={idx}
            className="space-y-2 border-b border-[var(--border-hairline)] pb-4"
          >
            <div className="h-3 w-40 animate-pulse rounded bg-[var(--bg-subtle)]" />
            <div className="h-5 w-4/5 animate-pulse rounded bg-[var(--bg-subtle)]" />
            <div className="h-4 w-full animate-pulse rounded bg-[var(--bg-subtle)]" />
          </div>
        ))}
      </div>
    </div>
  );
}
