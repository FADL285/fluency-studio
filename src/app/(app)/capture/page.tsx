import type { Metadata } from "next";
import { Suspense } from "react";
import { QuickCaptureForm } from "@/features/capture/quick-capture-form";

export const metadata: Metadata = { title: "Add a word" };

export default async function CapturePage({
  searchParams,
}: {
  searchParams: Promise<{ title?: string; text?: string; url?: string }>;
}) {
  const params = await searchParams;
  return (
    <Suspense
      fallback={
        <div className="mx-auto max-w-3xl space-y-4">
          <div className="h-24 rounded-2xl bg-surface-muted motion-safe:animate-pulse" />
          <div className="h-80 rounded-2xl bg-surface-muted motion-safe:animate-pulse" />
        </div>
      }
    >
      <QuickCaptureForm
        initialTitle={params.title}
        initialText={params.text}
        initialUrl={params.url}
      />
    </Suspense>
  );
}
