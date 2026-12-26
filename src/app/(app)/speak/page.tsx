"use client";

import * as React from "react";
import Link from "next/link";
import { BookOpen, Headphones, Mic, NotebookPen, Waves } from "lucide-react";
import { ArText } from "@/components/layout/bidi-text";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { DailyJournal } from "@/features/speaking/daily-journal";
import { ErrorLog } from "@/features/speaking/error-log";
import { PracticePlanCard } from "@/features/speaking/practice-plan-card";
import {
  VoiceCoach,
  type FinalizedSessionPayload,
} from "@/features/speaking/voice-coach";
import { WeakSoundsTracker } from "@/features/speaking/weak-sounds-tracker";
import type { AccentPreference } from "@/lib/types/domain";

type SpeakTabKey = "coach" | "weak-sounds" | "journal";

export default function SpeakPage() {
  const [activeTab, setActiveTab] = React.useState<SpeakTabKey>("coach");
  const [accent, setAccent] = React.useState<AccentPreference>("US");
  const [latestReport, setLatestReport] =
    React.useState<FinalizedSessionPayload | null>(null);
  const [refreshCount, setRefreshCount] = React.useState(0);

  return (
    <div className="mx-auto flex max-w-5xl flex-col gap-6">
      <header className="flex flex-col gap-4 border-b border-border pb-5 sm:flex-row sm:items-end sm:justify-between">
        <div className="space-y-1.5">
          <Badge variant="primary" className="gap-1">
            <Mic className="size-3" aria-hidden="true" />
            Live Speaking &amp; Ear Studio
          </Badge>
          <h1 className="font-display text-3xl font-bold tracking-tight text-ink">
            AI Voice Coach &amp; Native Upgrades
          </h1>
          <p className="text-sm leading-relaxed text-ink-muted">
            Practice natural back-and-forth speaking, drill Egyptian-specific
            sound traps, and turn daily 60-second thoughts into FSRS cards.
          </p>
          <ArText as="p" className="text-xs text-ink-muted">
            اتكلم براحتك مع الكوتش، ظبّط مخارج الحروف الصعبة زي الـ TH والـ P، وحوّل أخطاءك لكروت FSRS بضغطة واحدة.
          </ArText>
        </div>

        <Link
          href="/media"
          className="inline-flex min-h-11 shrink-0 items-center justify-center gap-2 rounded-xl border border-border-strong bg-surface px-4 py-2 text-sm font-semibold text-ink transition-colors hover:bg-surface-muted"
        >
          <Headphones className="size-4 text-primary" aria-hidden="true" />
          Shadowing Clips
        </Link>
      </header>

      <Tabs
        value={activeTab}
        onValueChange={(next) => setActiveTab(next as SpeakTabKey)}
      >
        <TabsList aria-label="Speaking studio sections">
          <TabsTrigger value="coach">
            <Mic className="size-4" aria-hidden="true" />
            AI Voice Coach
          </TabsTrigger>
          <TabsTrigger value="weak-sounds">
            <Waves className="size-4" aria-hidden="true" />
            Weak Sounds
          </TabsTrigger>
          <TabsTrigger value="journal">
            <NotebookPen className="size-4" aria-hidden="true" />
            1-Min Journal
          </TabsTrigger>
        </TabsList>

        <TabsContent value="coach" className="space-y-6 pt-2">
          <PracticePlanCard />

          <VoiceCoach
            onAccentChange={setAccent}
            onSessionFinalized={(payload) => {
              setLatestReport(payload);
              setRefreshCount((prev) => prev + 1);
            }}
          />

          <ErrorLog
            activeSession={latestReport?.session ?? null}
            activeCorrections={latestReport?.corrections ?? null}
            detectedWeakSounds={latestReport?.detectedWeakSounds ?? null}
            accent={accent}
            refreshTrigger={refreshCount}
          />
        </TabsContent>

        <TabsContent value="weak-sounds" className="pt-2">
          <WeakSoundsTracker />
        </TabsContent>

        <TabsContent value="journal" className="pt-2">
          <DailyJournal />
        </TabsContent>
      </Tabs>

      <footer className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-border bg-surface-muted/40 px-4 py-3 text-xs text-ink-muted">
        <span className="inline-flex items-center gap-1.5">
          <BookOpen className="size-3.5 text-primary" aria-hidden="true" />
          All saved speaking upgrades sync straight into your FSRS Memory Vault.
        </span>
        <Link
          href="/vault"
          className="font-semibold text-primary hover:underline"
        >
          Open Memory Vault →
        </Link>
      </footer>
    </div>
  );
}
