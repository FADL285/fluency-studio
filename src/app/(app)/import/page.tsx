import type { Metadata } from "next";
import { ImportSessionCard } from "@/features/courses/import-session";

export const metadata: Metadata = { title: "Import words & grammar" };

export default async function ImportPage({
  searchParams,
}: {
  searchParams: Promise<{ url?: string }>;
}) {
  const { url } = await searchParams;
  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-6">
      <header className="space-y-1.5 border-b border-border pb-5">
        <h1 className="font-display text-3xl font-bold tracking-tight text-ink">
          Import words &amp; grammar
        </h1>
        <p className="text-sm leading-relaxed text-ink-muted">
          Paste a link, upload a PDF or photo, or paste text. We pick out the
          words and grammar, mark what you already review, and add only the new
          ones to your daily Review.
        </p>
      </header>
      <ImportSessionCard initialUrl={typeof url === "string" ? url : undefined} />
    </div>
  );
}
