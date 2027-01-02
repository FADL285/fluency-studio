"use client";

import * as React from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { ChevronRight, Repeat } from "lucide-react";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { DailyJournal } from "@/features/speaking/daily-journal";
import { VoiceCoach } from "@/features/speaking/voice-coach";
import { WeakSoundsTracker } from "@/features/speaking/weak-sounds-tracker";

const TABS = [
  { value: "talk", label: "Talk" },
  { value: "sounds", label: "Sounds" },
  { value: "journal", label: "Journal" },
] as const;

export function SpeakView() {
  const params = useSearchParams();
  const asked = params.get("tab");
  const [tab, setTab] = React.useState<string>(TABS.some(({ value }) => value === asked) ? asked! : "talk");
  const [talking, setTalking] = React.useState(false);

  return (
    <div data-page-actions="true" className="mx-auto flex max-w-3xl flex-col gap-4">
      <h1 className="font-display text-2xl font-bold tracking-tight text-ink">Speak</h1>

      <Tabs value={tab} onValueChange={setTab}>
        {/* Another tab would drop the conversation, so there is none to tap until it ends. */}
        <TabsList aria-label="Ways to practice speaking" className={talking ? "hidden" : undefined}>
          {TABS.map(({ value, label }) => (
            <TabsTrigger key={value} value={value} className="flex-1">
              {label}
            </TabsTrigger>
          ))}
        </TabsList>

        {talking ? null : (
          <Link
            href="/media?mode=shadowing"
            className="flex min-h-14 items-center gap-3 rounded-2xl border border-border bg-surface px-4 py-2.5 transition-colors hover:bg-surface-muted"
          >
            <Repeat className="size-5 shrink-0 text-primary" aria-hidden="true" />
            <span className="min-w-0 flex-1">
              <span className="block text-sm font-semibold text-ink">Shadowing</span>
              <span className="block text-xs text-ink-muted">Hear a line, repeat it, compare your voice</span>
            </span>
            <ChevronRight className="size-4 shrink-0 text-ink-muted" aria-hidden="true" />
          </Link>
        )}

        <TabsContent value="talk" className="pt-2">
          <VoiceCoach
            initialPartnerId={params.get("persona")}
            onBusyChange={setTalking}
            onPracticeSounds={() => setTab("sounds")}
          />
        </TabsContent>
        <TabsContent value="sounds" className="pt-2">
          <WeakSoundsTracker />
        </TabsContent>
        <TabsContent value="journal" className="pt-2">
          <DailyJournal />
        </TabsContent>
      </Tabs>
    </div>
  );
}
