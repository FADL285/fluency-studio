"use client";

import * as React from "react";
import Link from "next/link";
import { BookOpen, Layers, Library, Plus } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { FsrsPlayer } from "@/features/flashcards/fsrs-player";
import { GrammarVault } from "@/features/flashcards/grammar-vault";
import { VocabVault } from "@/features/flashcards/vocab-vault";

export type VaultTabKey = "review" | "vocab" | "grammar";

export interface VaultViewProps {
  initialTab?: VaultTabKey;
}

export function VaultView({ initialTab = "review" }: VaultViewProps) {
  const [activeTab, setActiveTab] = React.useState<VaultTabKey>(initialTab);

  return (
    <div className="mx-auto flex max-w-4xl flex-col gap-6">
      <header className="flex flex-col gap-4 border-b border-border pb-5 sm:flex-row sm:items-end sm:justify-between">
        <div className="space-y-1.5">
          <Badge variant="primary" className="gap-1">
            <Layers className="size-3" aria-hidden="true" />
            Memory Vault · FSRS-6
          </Badge>
          <h1 className="font-display text-3xl font-bold tracking-tight text-ink">
            Review, Vocabulary &amp; Grammar
          </h1>
          <p className="text-sm text-ink-muted leading-relaxed">
            Active recall with Struggle Signal boosting, offline IndexedDB queue,
            and Egyptian Arabic explanations.
          </p>
        </div>

        <Link
          href="/capture"
          className="inline-flex min-h-11 shrink-0 items-center justify-center gap-2 rounded-xl border border-border-strong bg-surface px-4 py-2 text-sm font-semibold text-ink transition-colors hover:bg-surface-muted"
        >
          <Plus className="size-4 text-primary" aria-hidden="true" />
          Quick Capture
        </Link>
      </header>

      <Tabs
        value={activeTab}
        onValueChange={(next) => setActiveTab(next as VaultTabKey)}
      >
        <TabsList aria-label="Vault sections">
          <TabsTrigger value="review">
            <Layers className="size-4" aria-hidden="true" />
            Review Queue
          </TabsTrigger>
          <TabsTrigger value="vocab">
            <Library className="size-4" aria-hidden="true" />
            Vocab Vault
          </TabsTrigger>
          <TabsTrigger value="grammar">
            <BookOpen className="size-4" aria-hidden="true" />
            Grammar Notes
          </TabsTrigger>
        </TabsList>

        <TabsContent value="review" className="pt-2">
          <FsrsPlayer />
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
