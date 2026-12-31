"use client";

import * as React from "react";
import { CheckCircle2, ChevronDown } from "lucide-react";
import { toast } from "sonner";
import { ArText, EnText } from "@/components/layout/bidi-text";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { PairListening } from "@/features/speaking/pair-listening";
import { SoundSpeaking, type SoundSpeakingProps } from "@/features/speaking/sound-speaking";
import type { WeakSoundRecordDto } from "@/lib/speaking/types";
import { cn } from "@/lib/utils";

const byMastery = (sounds: WeakSoundRecordDto[]) => [...sounds].sort((a, b) => a.masteryScore - b.masteryScore);

/** Hear the difference first, when the sound has pairs of words, then say it. */
function SoundDrill({ sound, onSaved, onRated }: SoundSpeakingProps) {
  const [speaking, setSpeaking] = React.useState(sound.pairs.length === 0);
  const ref = React.useRef<HTMLDivElement>(null);

  // On a phone the answers and buttons of a sound low in the list would open below the screen.
  React.useEffect(() => {
    const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    ref.current?.closest("li")?.scrollIntoView({ block: "start", behavior: calm ? "auto" : "smooth" });
  }, []);

  return (
    <div ref={ref}>
      {speaking ? (
        <SoundSpeaking sound={sound} onSaved={onSaved} onRated={onRated} />
      ) : (
        <PairListening pairs={sound.pairs} onDone={() => setSpeaking(true)} />
      )}
    </div>
  );
}

export function WeakSoundsTracker() {
  const [weakSounds, setWeakSounds] = React.useState<WeakSoundRecordDto[]>([]);
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState<string | null>(null);

  const [activeDrillId, setActiveDrillId] = React.useState<string | null>(null);
  /** The open drill when a late answer arrives, not when it was asked for. */
  const openDrillRef = React.useRef<string | null>(null);

  const fetchWeakSounds = React.useCallback(async () => {
    const response = await fetch("/api/speaking/weak-sounds", {
      cache: "no-store",
    });
    const body = (await response.json().catch(() => null)) as {
      weakSounds?: WeakSoundRecordDto[];
      error?: string;
    } | null;

    if (!response.ok || !body?.weakSounds) {
      throw new Error(body?.error ?? "Could not load tracked weak sounds.");
    }
    return body.weakSounds;
  }, []);

  const loadWeakSounds = React.useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const items = await fetchWeakSounds();
      setWeakSounds(byMastery(items));
    } catch (err) {
      const message =
        err instanceof Error ? err.message : "Failed to load weak sounds.";
      setError(message);
    } finally {
      setLoading(false);
    }
  }, [fetchWeakSounds]);

  React.useEffect(() => {
    let active = true;
    fetchWeakSounds()
      .then((items) => {
        if (!active) return;
        setWeakSounds(byMastery(items));
        setError(null);
      })
      .catch((err: unknown) => {
        if (!active) return;
        const message =
          err instanceof Error ? err.message : "Failed to load weak sounds.";
        setError(message);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [fetchWeakSounds]);

  /** Closing a drill is when the list may move: the weakest comes first again. */
  const closeDrill = () => {
    openDrillRef.current = null;
    setActiveDrillId(null);
    setWeakSounds(byMastery);
  };

  const handleToggleDrill = (id: string) => {
    if (activeDrillId === id) {
      closeDrill();
      return;
    }
    openDrillRef.current = id;
    setActiveDrillId(id);
  };

  /** New numbers in the old order, so the open drill stays under the learner's finger. */
  const handleSaved = (id: string, saved: WeakSoundRecordDto[]) => {
    // Only the practiced sound: a late answer holds older numbers for the others.
    const fresh = saved.find((sound) => sound.id === id);
    if (!fresh) return;
    setWeakSounds((current) =>
      current.map((sound) => {
        // Answers can arrive out of order: the latest practice wins.
        const isNewer = (fresh.lastPracticedAt ?? "") >= (sound.lastPracticedAt ?? "");
        return sound.id === id && isNewer ? fresh : sound;
      }),
    );
    if (!openDrillRef.current) setWeakSounds(byMastery);
  };

  const handleRated = (id: string, saved: WeakSoundRecordDto[]) => {
    const rated = saved.find((sound) => sound.id === id);
    if (rated) toast.success(`عاش! ${rated.label}: ${rated.masteryScore}%`);
    handleSaved(id, saved);
    closeDrill();
  };

  if (loading) {
    return (
      <div className="space-y-2" aria-label="Loading your sounds" role="status">
        {[0, 1, 2, 3].map((idx) => (
          <div key={idx} className="h-18 rounded-2xl bg-surface-muted motion-safe:animate-pulse" />
        ))}
      </div>
    );
  }

  if (error) {
    return (
      <Card className="border-danger/30 bg-danger-soft/40">
        <CardContent className="flex flex-wrap items-center justify-between gap-3 py-5">
          <p className="font-medium text-danger">{error}</p>
          <Button variant="outline" onClick={() => void loadWeakSounds()}>
            Try again
          </Button>
        </CardContent>
      </Card>
    );
  }

  if (weakSounds.length === 0) {
    return (
      <div className="flex flex-col items-center gap-2 py-10 text-center">
        <CheckCircle2 className="size-8 text-success" aria-hidden="true" />
        <p className="font-display text-lg font-semibold text-ink">No sounds to practice yet</p>
        <ArText as="p" className="text-sm text-ink-muted">
          اتكلم مع الكوتش، وأي صوت محتاج تظبيط هيظهر هنا.
        </ArText>
      </div>
    );
  }

  return (
    <section aria-label="Sounds to practice" className="space-y-3">
      <ArText as="p" className="text-sm text-ink-muted">
        اختار صوت واتمرن عليه دقيقة. الأضعف فوق.
      </ArText>
      <ul className="space-y-2">
        {weakSounds.map((item) => {
          const open = activeDrillId === item.id;
          return (
            <li
              key={item.id}
              className={cn("scroll-mt-20 rounded-2xl border bg-surface", open ? "border-primary/50" : "border-border")}
            >
              <button
                type="button"
                aria-expanded={open}
                aria-controls={`sound-${item.id}`}
                onClick={() => handleToggleDrill(item.id)}
                className="flex min-h-18 w-full cursor-pointer items-center gap-3 rounded-2xl px-4 py-3 text-left"
              >
                <span className="min-w-0 flex-1 space-y-1.5">
                  <EnText className="block text-sm font-semibold text-ink">{item.label}</EnText>
                  <Progress
                    value={item.masteryScore}
                    label={`${item.label} mastery`}
                    indicatorClassName={item.masteryScore >= 80 ? "bg-success" : "bg-primary"}
                  />
                </span>
                <span className="text-xs text-ink-muted tabular-nums">{item.masteryScore}%</span>
                <ChevronDown
                  className={cn(
                    "size-4 shrink-0 text-ink-muted transition-transform motion-reduce:transition-none",
                    open && "rotate-180",
                  )}
                  aria-hidden="true"
                />
              </button>

              {open ? (
                <div id={`sound-${item.id}`} className="space-y-4 border-t border-border px-4 py-4">
                  <ArText as="p" className="text-sm text-ink">
                    {item.tipAr}
                  </ArText>

                  <SoundDrill
                    sound={item}
                    onSaved={(saved) => handleSaved(item.id, saved)}
                    onRated={(saved) => handleRated(item.id, saved)}
                  />
                </div>
              ) : null}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
