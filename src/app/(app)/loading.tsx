/**
 * Instant fallback for every page inside the app shell.
 *
 * Every page here is rendered on demand, so without this file a tap on the nav
 * waits for the server before anything changes on screen. With it, Next.js
 * prefetches this skeleton and swaps it in the moment a link is pressed, while
 * the real page streams in behind it.
 */
export default function AppLoading() {
  return (
    <div
      role="status"
      aria-live="polite"
      aria-busy="true"
      className="mx-auto flex max-w-5xl flex-col gap-6"
    >
      <span className="visually-hidden">Loading…</span>
      <div className="space-y-2 border-b border-border pb-5" aria-hidden="true">
        <div className="h-5 w-32 rounded-full bg-surface-muted motion-safe:animate-pulse" />
        <div className="h-8 w-2/3 max-w-md rounded-lg bg-surface-muted motion-safe:animate-pulse" />
        <div className="h-4 w-full max-w-xl rounded bg-surface-muted motion-safe:animate-pulse" />
      </div>
      <div className="grid gap-4 sm:grid-cols-2" aria-hidden="true">
        <div className="h-36 rounded-2xl border border-border bg-surface motion-safe:animate-pulse" />
        <div className="h-36 rounded-2xl border border-border bg-surface motion-safe:animate-pulse" />
      </div>
      <div className="h-48 rounded-2xl border border-border bg-surface motion-safe:animate-pulse" aria-hidden="true" />
    </div>
  );
}
