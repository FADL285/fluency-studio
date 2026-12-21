"use client";

import { ErrorFallback } from "@/components/layout/error-fallback";

/** Catches render errors in any page inside the app shell; the nav stays usable. */
export default function AppError({ error, retry }: { error: unknown; retry: () => void }) {
  return <ErrorFallback error={error} retry={retry} />;
}
