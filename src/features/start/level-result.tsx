"use client";

import * as React from "react";
import Link from "next/link";
import { ArrowRight, Loader2 } from "lucide-react";
import { ArText, EnText } from "@/components/layout/bidi-text";
import { useStudioSession } from "@/components/layout/studio-session";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { LEVEL_AR, ScreenTitle } from "@/features/start/screen-parts";
import { saveLevel } from "@/lib/query/save-level";
import type { CefrLevel } from "@/lib/types/domain";

/** Saves the level, then offers the one lesson to start with. */
export function LevelResult({ level, onChange }: { level: CefrLevel; onChange: () => void }) {
  const { dailySummary, refreshSession } = useStudioSession();
  const [state, setState] = React.useState<"saving" | "saved" | "failed">("saving");

  const save = async () => {
    try {
      await saveLevel(level);
    } catch {
      setState("failed");
      return;
    }
    // The lesson depends on the level just saved.
    await refreshSession();
    setState("saved");
  };
  const saveFirst = React.useEffectEvent(save);
  const started = React.useRef(false);
  React.useEffect(() => {
    // Once, also when React runs the effect twice in development.
    if (started.current) return;
    started.current = true;
    void saveFirst();
  }, []);

  return (
    <>
      <div className="space-y-2">
        <ScreenTitle>
          Your level: <span className="text-primary">{level}</span>
        </ScreenTitle>
        <ArText as="p" className="text-left text-base text-ink-muted">
          {LEVEL_AR[level]}
        </ArText>
        <button
          type="button"
          onClick={onChange}
          disabled={state === "saving"}
          className="inline-flex min-h-11 cursor-pointer items-center text-sm font-semibold text-primary hover:underline disabled:opacity-60"
        >
          Doesn&apos;t feel right? Change it
        </button>
      </div>

      {state === "failed" ? (
        <Card role="alert" className="flex flex-col gap-3 border-danger/35 bg-danger-soft/60 p-5">
          <p className="text-sm font-medium text-danger">Your level wasn&apos;t saved. Check your connection.</p>
          <Button
            variant="outline"
            onClick={() => {
              setState("saving");
              void save();
            }}
          >
            Try again
          </Button>
        </Card>
      ) : null}
      {state === "saving" ? (
        <p role="status" className="flex min-h-24 items-center gap-2 text-sm text-ink-muted">
          <Loader2 className="size-4 animate-spin motion-reduce:animate-none" aria-hidden="true" />
          Finding your first lesson…
        </p>
      ) : null}
      {state === "saved" && dailySummary?.courseHome?.continueLesson ? (
        // A learner with a course already has a lesson on Today.
        <Link href="/" className={buttonVariants({ size: "lg" })}>
          Go to Today
        </Link>
      ) : null}
      {state === "saved" && !dailySummary?.courseHome?.continueLesson ? (
        // A plan from before the change can still hold the old level's lesson.
        <FirstLesson lesson={dailySummary?.pathLesson?.cefrLevel === level ? dailySummary.pathLesson : null} />
      ) : null}
    </>
  );
}

function FirstLesson({ lesson }: { lesson: { unitId: string; title: string } | null }) {
  return (
    <div className="flex flex-col gap-3">
      <Card className="flex flex-col gap-4 border-primary/30 bg-gradient-to-br from-surface to-primary-soft/50 p-5">
        <div className="space-y-1">
          <p className="text-sm font-medium text-ink-muted">Start with this lesson</p>
          <EnText as="p" className="font-display text-xl font-bold text-ink">
            {lesson?.title ?? "The A1 to C2 path"}
          </EnText>
          <ArText as="p" className="text-left text-sm text-ink-muted">
            قاعدة واحدة وكام كلمة. ضيف كلماته للمراجعة، وهنفكّرك بيها قبل ما تنساها.
          </ArText>
        </div>
        <Link href={lesson ? `/learn/${lesson.unitId}` : "/learn?tab=path"} className={buttonVariants({ size: "lg" })}>
          Start the lesson
          <ArrowRight className="size-4" aria-hidden="true" />
        </Link>
      </Card>
      <Link href="/learn?tab=course" className={buttonVariants({ variant: "outline", size: "lg" })}>
        I&apos;m taking a course
      </Link>
    </div>
  );
}
