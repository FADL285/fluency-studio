import type { Metadata } from "next";
import { VaultView, type VaultTabKey } from "@/features/flashcards/vault-view";

export const metadata: Metadata = { title: "Review" };

function normalizeTab(tab?: string): VaultTabKey {
  if (tab === "vocab" || tab === "grammar") {
    return tab;
  }
  return "review";
}

export default async function VaultPage({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string; lessonId?: string; courseId?: string }>;
}) {
  const params = await searchParams;
  const scope =
    params.lessonId || params.courseId
      ? { lessonId: params.lessonId, courseId: params.courseId }
      : undefined;
  return (
    <VaultView
      key={params.lessonId ?? params.courseId ?? "all"}
      initialTab={normalizeTab(params.tab)}
      scope={scope}
    />
  );
}
