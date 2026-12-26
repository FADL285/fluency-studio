"use client";

import * as React from "react";
import Link from "next/link";
import { ArrowRight, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { ArText } from "@/components/layout/bidi-text";
import { useStudioSession } from "@/components/layout/studio-session";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { CEFR_LEVELS, knownLevel, sameLevelForAllSkills } from "@/lib/levels";
import type { CefrLevel } from "@/lib/types/domain";
import { cn } from "@/lib/utils";

/** The learner's level, picked by hand or found by the test. Each tap saves right away. */
export function LevelCard() {
  const { profile, isLoadingSession, refreshSession } = useStudioSession();
  const [saving, setSaving] = React.useState<CefrLevel | null>(null);

  // Until the learner picks or takes the test, the profile holds a guess: show nothing selected.
  const saved = knownLevel(profile?.cefrBySkill);
  const level = saving ?? saved;

  const pick = async (next: CefrLevel) => {
    if (saving || next === level) return;
    setSaving(next);
    try {
      const response = await fetch("/api/profile", {
        method: "PATCH",
        signal: AbortSignal.timeout(15_000),
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ cefrBySkill: sameLevelForAllSkills(next) }),
      });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      await refreshSession();
      toast.success(`Your level is ${next}.`);
    } catch {
      toast.error("Could not save your level. Try again.");
    } finally {
      setSaving(null);
    }
  };

  return (
    <Card id="level" className="scroll-mt-20">
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          Your level
          {saving ? <Loader2 className="size-4 animate-spin text-ink-muted" aria-hidden="true" /> : null}
        </CardTitle>
        <CardDescription>Decides which new words come first in Review.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <div role="group" aria-label="Your level" className="grid grid-cols-3 gap-2 sm:grid-cols-6">
          {CEFR_LEVELS.map((option) => (
            <button
              key={option}
              type="button"
              aria-pressed={level === option}
              disabled={saving !== null || !profile}
              onClick={() => void pick(option)}
              className={cn(
                "min-h-11 cursor-pointer rounded-xl border px-3 py-2 text-sm font-semibold transition-colors disabled:cursor-wait",
                level === option
                  ? "border-primary bg-primary-soft text-primary"
                  : "border-border bg-surface-muted text-ink-muted hover:border-border-strong hover:text-ink",
              )}
            >
              {option}
            </button>
          ))}
        </div>
        {!profile && !isLoadingSession ? (
          <div role="alert" className="flex flex-wrap items-center gap-3 text-sm text-ink">
            Could not load your level.
            <Button type="button" variant="outline" className="min-h-11" onClick={() => void refreshSession()}>
              Try again
            </Button>
          </div>
        ) : null}
        <ArText as="p" className="text-xs leading-relaxed text-ink-muted">
          كلمات كورساتك بتيجي الأول مهما كان مستواها، وبالتساوي بين الكورسات. بعدها الكلمات اللي حفظتها
          من بره حسب مستواك، والأصعب بيستنى دوره ومش بيتمسح.
        </ArText>
        <Link
          href="/ielts?tab=placement"
          className="inline-flex min-h-11 items-center gap-1 text-sm font-semibold text-primary hover:underline"
        >
          Not sure? Take the 12-minute test
          <ArrowRight className="size-3.5" aria-hidden="true" />
        </Link>
      </CardContent>
    </Card>
  );
}
