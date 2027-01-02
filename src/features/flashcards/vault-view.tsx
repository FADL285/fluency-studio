"use client";

import * as React from "react";
import Link from "next/link";
import { ArrowLeft, BookOpen, Layers, Library } from "lucide-react";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { FsrsPlayer } from "@/features/flashcards/fsrs-player";
import { GrammarVault } from "@/features/flashcards/grammar-vault";
import type { FsrsReviewScope } from "@/features/flashcards/review-session";
import { VocabVault } from "@/features/flashcards/vocab-vault";

export type VaultTabKey = "review" | "vocab" | "grammar";

export interface VaultViewProps {
  initialTab?: VaultTabKey;
  /** Review only one lesson or course (from the course pages). */
  scope?: FsrsReviewScope;
}

export function VaultView({ initialTab = "review", scope }: VaultViewProps) {
  const [activeTab, setActiveTab] = React.useState<VaultTabKey>(initialTab);
  // The review loads when its tab is first opened, and keeps its place from then on.
  const [reviewOpened, setReviewOpened] = React.useState(initialTab === "review");
  const [scopeLabel, setScopeLabel] = React.useState<string | null>(null);

  if (scope?.lessonId || scope?.courseId) {
    const backHref = scope.lessonId
      ? `/lessons/${scope.lessonId}`
      : `/courses/${scope.courseId}`;
    return (
      <div className="mx-auto flex max-w-4xl flex-col gap-6">
        <header className="flex flex-col gap-2 border-b border-border pb-5 focus-mode:sr-only">
          <Link
            href={backHref}
            className="inline-flex w-fit items-center gap-1 text-xs font-medium text-ink-muted hover:text-ink focus-mode:hidden"
          >
            <ArrowLeft className="size-3.5" aria-hidden="true" />
            Back to {scope.lessonId ? "lesson" : "course"}
          </Link>
          <h1 className="font-display text-3xl font-bold tracking-tight text-ink">
            Review{scopeLabel ? `: ${scopeLabel}` : ""}
          </h1>
          <p className="text-sm text-ink-muted focus-mode:hidden">
            Only cards from this {scope.lessonId ? "lesson" : "course"}.{" "}
            <Link href="/vault" className="font-semibold text-primary hover:underline">
              Review everything
            </Link>
          </p>
        </header>
        <FsrsPlayer scope={scope} exitHref={backHref} onScopeLabel={setScopeLabel} />
      </div>
    );
  }

  return (
    <div className="mx-auto flex max-w-4xl flex-col gap-3 sm:gap-6">
      <header className="flex flex-col gap-1.5 sm:border-b sm:border-border sm:pb-5 focus-mode:sr-only">
        <div className="space-y-1.5">
          <h1 className="font-display text-3xl font-bold tracking-tight text-ink">
            Review
          </h1>
          <p className="hidden text-sm text-ink-muted leading-relaxed sm:block">
            Your saved words and grammar, brought back right before you forget
            them.
          </p>
        </div>
      </header>

      <Tabs
        value={activeTab}
        onValueChange={(next) => {
          setActiveTab(next as VaultTabKey);
          if (next === "review") setReviewOpened(true);
        }}
      >
        <TabsList aria-label="Review sections" className="focus-mode:hidden">
          <TabsTrigger value="review">
            <Layers className="size-4" aria-hidden="true" />
            Today
          </TabsTrigger>
          <TabsTrigger value="vocab">
            <Library className="size-4" aria-hidden="true" />
            Words
          </TabsTrigger>
          <TabsTrigger value="grammar">
            <BookOpen className="size-4" aria-hidden="true" />
            Grammar
          </TabsTrigger>
        </TabsList>

        <TabsContent value="review" keepMounted={reviewOpened} className="pt-2 focus-mode:pt-0">
          <FsrsPlayer active={activeTab === "review"} />
        </TabsContent>

        <TabsContent value="vocab" className="pt-2">
          <VocabVault />
        </TabsContent>

        <TabsContent value="grammar" className="pt-2">
          <GrammarVault />
        </TabsContent>
      </Tabs>
    </div>
  );
}
