"use client";

import * as React from "react";
import { BookOpen, Layers, Library } from "lucide-react";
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
      <header className="flex flex-col gap-1.5 border-b border-border pb-5">
        <div className="space-y-1.5">
          <h1 className="font-display text-3xl font-bold tracking-tight text-ink">
            Review
          </h1>
          <p className="text-sm text-ink-muted leading-relaxed">
            Your saved words and grammar, brought back right before you forget
            them.
          </p>
        </div>
      </header>

      <Tabs
        value={activeTab}
        onValueChange={(next) => setActiveTab(next as VaultTabKey)}
      >
        <TabsList aria-label="Vault sections">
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
