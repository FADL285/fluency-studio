"use client";

import Link from "next/link";
import { useEffect } from "react";
import { ArText } from "@/components/layout/bidi-text";
import { Button } from "@/components/ui/button";

/** The server-log id Next.js attaches to errors thrown in Server Components. */
export function errorDigest(error: unknown): string | undefined {
  if (error instanceof Error && "digest" in error && typeof error.digest === "string") {
    return error.digest;
  }
  return undefined;
}

/**
 * Shown in place of a page that threw while rendering. "Try again" re-fetches the
 * page from the server, which fixes most cold-start and network failures.
 */
export function ErrorFallback({ error, retry }: { error: unknown; retry: () => void }) {
  const digest = errorDigest(error);

  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <div role="alert" className="mx-auto flex max-w-xl flex-col items-start gap-4 py-10">
      <p className="text-xs font-semibold uppercase tracking-[0.18em] text-danger">Something went wrong</p>
      <h1 className="font-display text-2xl font-semibold text-ink">This page could not load.</h1>
      <ArText as="p" className="text-ink-muted">
        حصلت مشكلة وإحنا بنحمّل الصفحة. جرّب تاني، ولو فضلت المشكلة ارجع للصفحة الرئيسية. مراجعاتك محفوظة.
      </ArText>
      <div className="flex flex-wrap gap-3">
        <Button onClick={() => retry()}>Try again</Button>
        <Link
          href="/"
          className="inline-flex min-h-11 items-center rounded-xl border border-border-strong bg-surface px-4 text-sm font-medium text-ink hover:bg-surface-muted"
        >
          Back to Today
        </Link>
      </div>
      {digest ? <p className="font-mono text-xs text-ink-muted">Error id: {digest}</p> : null}
    </div>
  );
}
