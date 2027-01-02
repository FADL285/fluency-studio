"use client";

import * as React from "react";
import Link from "next/link";
import { motion, useReducedMotion } from "motion/react";
import {
  CheckCircle2,
  CloudOff,
  Coffee,
  Flame,
  Layers,
  Pencil,
  Plus,
  RefreshCw,
  RotateCw,
  Sparkles,
  Wifi,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { AudioButton } from "@/components/interactive-text/audio-button";
import { InteractiveText } from "@/components/interactive-text/interactive-text";
import { ArText, EnText } from "@/components/layout/bidi-text";
import { PendingExplanation } from "@/components/layout/pending-explanation";
import { useStudioSession } from "@/components/layout/studio-session";
import { knownLevel } from "@/lib/levels";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { containsArabic } from "@/lib/courses/parse";
import { isVocabSiblingType } from "@/lib/fsrs/siblings";
import { EditWordSheet } from "./edit-word-sheet";
import { examplesFrom, GrammarCardFront } from "./grammar-card-front";
import { NewCardLesson } from "./new-card-lesson";
import {
  createReviewSession,
  type FsrsReviewScope,
  type ReviewNotice,
} from "./review-session";
import {
  RECALL_FLIP_LABEL,
  RECALL_KIND_LABEL,
  RecallCardFront,
} from "./recall-card-front";
import type { FsrsRatingKey, VocabItemDto } from "@/lib/types/domain";
import { cn } from "@/lib/utils";

const RATING_BUTTONS: Array<{
  key: FsrsRatingKey;
  label: string;
  shortcut: string;
  tone: string;
}> = [
  {
    key: "again",
    label: "Again",
    shortcut: "1",
    tone: "border-danger/35 bg-danger-soft text-danger hover:bg-danger/15",
  },
  {
    key: "hard",
    label: "Hard",
    shortcut: "2",
    tone: "border-accent/40 bg-accent-soft text-accent-ink hover:bg-accent/20",
  },
  {
    key: "good",
    label: "Good",
    shortcut: "3",
    tone: "border-primary/35 bg-primary-soft text-primary hover:bg-primary/20",
  },
  {
    key: "easy",
    label: "Easy",
    shortcut: "4",
    tone: "border-success/35 bg-success-soft text-success hover:bg-success/20",
  },
];

export function isSelfFsrsUpdateEvent(event: Event): boolean {
  return (event as CustomEvent<{ source?: string }>).detail?.source === "fsrs-player";
}

export interface FsrsPlayerProps {
  /** Limit the session to one lesson's or course's cards. */
  scope?: FsrsReviewScope;
  /** False while another tab covers the session, which keeps its place. */
  active?: boolean;
  /** Where closing a full-screen session leads. Without it, the session waits on this page. */
  exitHref?: string;
  /** Receives the lesson/course title once a scoped session loads. */
  onScopeLabel?: (label: string) => void;
}

function showNotice({ kind, text }: ReviewNotice): void {
  toast[kind](text);
}

function announceStudyData(): void {
  window.dispatchEvent(
    new CustomEvent("fluency:vocab-updated", { detail: { source: "fsrs-player" } }),
  );
}

/** Tells the learner that more new words are scheduled for the next days, and where to change it. */
function NewCardsWaitingNote({ waiting, perDay }: { waiting: number; perDay: number | null }) {
  return (
    <p className="rounded-xl border border-border bg-surface/70 px-3 py-2 text-sm text-ink-muted">
      <span className="font-semibold text-ink">{waiting}</span>{" "}
      new {waiting === 1 ? "word is" : "words are"} waiting for the next days
      {perDay ? ` (${perDay} a day)` : ""}.{" "}
      <Link href="/settings#review-pace" className="font-semibold text-primary underline-offset-2 hover:underline">
        Change
      </Link>
    </p>
  );
}

export function FsrsPlayer(props: FsrsPlayerProps) {
  const userId = useStudioSession().userId ?? "demo-learner-local";
  const { lessonId, courseId } = props.scope ?? {};
  // Another learner or another lesson is another session.
  return <PlayerSession key={`${userId}:${lessonId}:${courseId}`} userId={userId} {...props} />;
}

function PlayerSession({ userId, scope, active = true, exitHref, onScopeLabel }: FsrsPlayerProps & { userId: string }) {
  const prefersReducedMotion = useReducedMotion();
  const { dailySummary, profile, openQuickCapture } = useStudioSession();
  const isScoped = Boolean(scope?.lessonId || scope?.courseId);
  const [editing, setEditing] = React.useState<VocabItemDto | null>(null);

  const [session] = React.useState(() =>
    createReviewSession({ userId, scope, onNotice: showNotice, onStudyDataChanged: announceStudyData }),
  );
  const state = React.useSyncExternalStore(session.subscribe, session.getState, session.getState);
  const { current, onBreak, queue, flipped, isLesson, submitting, chunkDone, chunkTotal, scopeLabel } = state;

  // On a phone the session fills the screen, until the learner closes it.
  const [paused, setPaused] = React.useState(false);
  const cardWaiting = state.loading || Boolean(current && !onBreak);
  // Closed on its last card, or before an empty queue loaded: there is nothing to continue.
  if (paused && !cardWaiting) setPaused(false);
  const away = paused || !active;
  React.useEffect(() => session.setPaused(away), [away, session]);
  const inFocus = !away && cardWaiting;

  React.useEffect(() => {
    const syncOnlineState = () => session.setOnline(navigator.onLine);
    const handleVocabUpdated = (event: Event) => {
      if (isSelfFsrsUpdateEvent(event)) return;
      // A card that isn't due yet is missing from the fresh list, so the correction comes along.
      const { corrected } = (event as CustomEvent<{ corrected?: VocabItemDto } | null>).detail ?? {};
      if (corrected) session.replaceWord(corrected);
      void session.refresh();
    };
    window.addEventListener("online", syncOnlineState);
    window.addEventListener("offline", syncOnlineState);
    window.addEventListener("fluency:vocab-updated", handleVocabUpdated);
    const stop = session.start();

    return () => {
      stop();
      window.removeEventListener("online", syncOnlineState);
      window.removeEventListener("offline", syncOnlineState);
      window.removeEventListener("fluency:vocab-updated", handleVocabUpdated);
    };
  }, [session]);

  // After reading down a long answer, the next card must start at its top.
  const cardTop = React.useRef<HTMLDivElement>(null);
  const { turn } = state;
  React.useEffect(() => {
    const card = cardTop.current;
    if (turn > 0 && card && card.getBoundingClientRect().top < 64) card.scrollIntoView({ block: "start" });
  }, [turn]);

  // Flipping or rating removes the button that had the focus. Put it on the side that shows now,
  // so the keyboard keeps its place and a screen reader reads the answer or the next card.
  const frontRef = React.useRef<HTMLDivElement>(null);
  const backRef = React.useRef<HTMLDivElement>(null);
  const shownSide = current ? `${current.card.id}:${turn}:${flipped}` : null;
  const focusedSide = React.useRef<string | null>(null);
  React.useEffect(() => {
    if (!shownSide || focusedSide.current === shownSide) return;
    const isFirstCard = focusedSide.current === null;
    focusedSide.current = shownSide;
    // Opening the page leaves the focus where it is.
    if (isFirstCard) return;
    (flipped ? backRef : frontRef).current?.focus({ preventScroll: true });
  }, [flipped, shownSide]);

  // Closing and continuing remove the focused button too.
  const playerRef = React.useRef<HTMLDivElement>(null);
  const continueRef = React.useRef<HTMLButtonElement>(null);
  const wasPaused = React.useRef(false);
  React.useEffect(() => {
    if (wasPaused.current === paused) return;
    wasPaused.current = paused;
    // Somewhere else by now, such as in the word list: leave it there.
    if (!active || document.activeElement !== document.body) return;
    const shown = paused ? continueRef.current : flipped ? backRef.current : frontRef.current;
    (shown ?? playerRef.current)?.focus({ preventScroll: true });
  }, [active, flipped, paused]);

  // Cards may have been reviewed on another device while this tab was covered.
  const wasActive = React.useRef(active);
  React.useEffect(() => {
    if (active && !wasActive.current) void session.refresh();
    wasActive.current = active;
  }, [active, session]);

  React.useEffect(() => {
    if (scopeLabel) onScopeLabel?.(scopeLabel);
  }, [onScopeLabel, scopeLabel]);

  // Recall cards (Arabic -> English, listening) hide the English word on the front.
  const recallKind =
    current?.vocab && isVocabSiblingType(current.card.itemType)
      ? current.card.itemType
      : null;

  // Keyboard shortcuts: Space to flip or finish a lesson, 1-4 to rate when flipped
  React.useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.isContentEditable)
      ) {
        return;
      }

      if (!current || away) return;

      // While a dialog (e.g. the word lookup sheet) is open, its keys belong to it:
      // never flip or rate the card behind it.
      if (
        target?.closest('[role="dialog"], [role="alertdialog"]') ||
        document.querySelector(
          '[aria-modal="true"], [role="dialog"][data-state="open"], [role="alertdialog"][data-state="open"]',
        )
      ) {
        return;
      }

      // Space on a focused control (Hint, audio, a word) activates that control, not the flip.
      const onControl = Boolean(
        target?.closest('button, a, [role="button"], [data-word], [data-no-flip="true"]'),
      );
      if (event.key === " " && !flipped && !onControl) {
        event.preventDefault();
        // A held key must not run through the new cards.
        if (event.repeat) return;
        if (isLesson) session.finishLesson();
        else session.flip(true);
        return;
      }

      if (flipped && !submitting) {
        if (event.key === "1") void session.rate("again");
        else if (event.key === "2") void session.rate("hard");
        else if (event.key === "3") void session.rate("good");
        else if (event.key === "4") void session.rate("easy");
      }
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [current, flipped, isLesson, away, session, submitting]);

  // Correct the word in place: reloading the queue would flip the card and restart the session.
  const handleWordEdited = (item: VocabItemDto) => {
    session.replaceWord(item);
    announceStudyData();
  };

  const handleCardSurfaceClick = (event: React.MouseEvent<HTMLDivElement>) => {
    const target = event.target as HTMLElement | null;
    // Clicks inside portals (e.g. the word lookup sheet opened from the
    // card's sentence) bubble through the React tree but are not DOM
    // children of the card. They must never flip it.
    if (!target || !event.currentTarget.contains(target)) return;
    if (
      target.closest(
        'button, a, input, textarea, [data-word], [data-no-flip="true"]',
      )
    ) {
      return;
    }
    session.flip();
  };

  const statusLabel = !state.online
    ? state.pendingCount > 0
      ? `Offline · ${state.pendingCount} Queued`
      : "Offline Mode"
    : state.pendingCount > 0
      ? `Online · ${state.pendingCount} Pending Sync`
      : "Online · Queue Synced";

  const exitClass =
    "-ml-2 inline-flex size-11 shrink-0 items-center justify-center rounded-xl text-ink-muted hover:text-ink md:hidden";
  const exitIcon = <X className="size-6" aria-hidden="true" />;
  const exit = exitHref ? (
    <Link href={exitHref} aria-label="Close review" className={exitClass}>
      {exitIcon}
    </Link>
  ) : (
    <button type="button" aria-label="Close review" onClick={() => setPaused(true)} className={exitClass}>
      {exitIcon}
    </button>
  );

  return (
    <div ref={playerRef} tabIndex={-1} className="flex flex-col gap-5 outline-none focus-mode:gap-3">
      <div
        data-focus-mode={inFocus ? "true" : undefined}
        className={cn(
          "flex items-center gap-3 empty:hidden",
          !current && "md:hidden",
          // Takes the place of the app's top bar.
          "focus-mode:sticky focus-mode:top-0 focus-mode:z-30 focus-mode:-mx-4 focus-mode:bg-canvas focus-mode:px-4 focus-mode:py-2 sm:focus-mode:-mx-6 sm:focus-mode:px-6",
        )}
      >
        {inFocus ? exit : null}
          {chunkTotal > 0 && !onBreak && current ? (
        <div className="flex-1 space-y-1.5">
          <div className="flex items-center justify-between text-xs font-medium text-ink-muted">
            <span>
              {chunkDone} / {chunkTotal} in this session
            </span>
            {queue.length > chunkTotal - chunkDone ? (
              <span>{queue.length - (chunkTotal - chunkDone)} more after</span>
            ) : null}
          </div>
          <Progress
            value={chunkDone}
            max={chunkTotal}
            label="Review session progress"
          />
        </div>
      ) : null}
      </div>

      {/* Sync status: only shown when there is something to act on */}
      {!state.online || state.pendingCount > 0 || state.offlineCopy || state.practiceAll ? (
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-border bg-surface p-4">
        <div className="flex flex-wrap items-center gap-2.5">
          <Badge
            variant={!state.online ? "accent" : state.pendingCount > 0 ? "primary" : "success"}
            className="gap-1.5 px-3 py-1"
          >
            {state.online ? (
              <Wifi className="size-3.5" aria-hidden="true" />
            ) : (
              <CloudOff className="size-3.5" aria-hidden="true" />
            )}
            <span>{statusLabel}</span>
          </Badge>

          {state.offlineCopy ? (
            <Badge variant="outline" className="text-[11px]">
              Saved offline copy
            </Badge>
          ) : null}

          {state.practiceAll ? (
            <Badge variant="primary" className="text-[11px]">
              Practicing all cards
            </Badge>
          ) : null}
        </div>

        <div className="flex items-center gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => void session.syncNow()}
            disabled={state.syncing}
            className="gap-1.5"
          >
            <RefreshCw
              className={cn("size-3.5", state.syncing && "animate-spin")}
              aria-hidden="true"
            />
            Sync Pending{state.pendingCount > 0 ? ` (${state.pendingCount})` : ""}
          </Button>
        </div>
      </div>
      ) : null}

      {/* Behind another tab the card is gone, and its audio stops with it. */}
      {!active ? null : paused ? (
        <Card className="p-6 text-center">
          <CardContent className="mx-auto flex max-w-md flex-col items-center gap-3 p-0">
            <p className="text-sm text-ink-muted">Your place is kept.</p>
            <Button ref={continueRef} variant="primary" onClick={() => setPaused(false)} className="w-full gap-2">
              <Layers className="size-4" aria-hidden="true" />
              Continue review
            </Button>
          </CardContent>
        </Card>
      ) : state.loading ? (
        <Card className="p-8">
          <div className="space-y-4">
            <div className="h-6 w-32 rounded-full bg-surface-muted motion-safe:animate-pulse" />
            <div className="h-12 w-64 rounded-xl bg-surface-muted motion-safe:animate-pulse" />
            <div className="h-24 w-full rounded-xl bg-surface-muted motion-safe:animate-pulse" />
          </div>
        </Card>
      ) : onBreak ? (
        <Card className="border-primary/25 bg-gradient-to-br from-surface to-primary-soft/35 p-6 sm:p-10 text-center">
          <CardContent className="mx-auto flex max-w-md flex-col items-center gap-4 p-0">
            <span className="inline-flex size-14 items-center justify-center rounded-2xl bg-success-soft text-success">
              <Coffee className="size-7" aria-hidden="true" />
            </span>
            <div className="space-y-2">
              <h2 className="font-display text-2xl font-bold text-ink">
                Session done: {chunkDone} {chunkDone === 1 ? "card" : "cards"}
              </h2>
              <ArText as="p" className="text-base text-ink-muted text-center">
                {`برافو! فاضل ${queue.length} ${queue.length === 1 ? "كارت" : "كروت"} النهاردة. كمّل دلوقتي، أو خد بريك وارجع بعدين.`}
              </ArText>
            </div>
            <div className="flex w-full flex-col gap-2.5 pt-2 sm:w-auto sm:flex-row sm:justify-center">
              <Button variant="primary" onClick={session.startNextChunk} className="gap-2">
                <RotateCw className="size-4" aria-hidden="true" />
                Keep going ({Math.min(state.sessionSize, queue.length)} more)
              </Button>
              <Link
                href="/"
                className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-border-strong bg-surface px-4 py-2 text-sm font-semibold text-ink transition-colors hover:bg-surface-muted"
              >
                Done for now
              </Link>
            </div>
          </CardContent>
        </Card>
      ) : !current && state.loadError ? (
        <Card className="p-6 sm:p-10 text-center">
          <CardContent className="mx-auto flex max-w-md flex-col items-center gap-3 p-0">
            <p className="text-sm text-ink-muted">{state.loadError}</p>
            <Button variant="outline" onClick={() => void session.load(state.practiceAll)} className="gap-2">
              <RefreshCw className="size-4" aria-hidden="true" />
              Try again
            </Button>
          </CardContent>
        </Card>
      ) : !current && isScoped && state.deckSize === 0 && state.completedCount === 0 ? (
        <Card className="p-6 sm:p-10 text-center">
          <CardContent className="mx-auto flex max-w-md flex-col items-center gap-3 p-0">
            <h2 className="font-display text-xl font-bold text-ink">
              Nothing to review here yet
            </h2>
            <ArText as="p" className="text-sm text-ink-muted text-center">
              ضيف كلمات أو قاعدة جرامر للدرس الأول، وبعدها تقدر تراجعه من هنا.
            </ArText>
          </CardContent>
        </Card>
      ) : !current && state.deckSize === 0 && state.completedCount === 0 ? (
        <Card className="border-primary/25 bg-gradient-to-br from-surface to-primary-soft/35 p-6 sm:p-10 text-center">
          <CardContent className="mx-auto flex max-w-md flex-col items-center gap-4 p-0">
            <span className="inline-flex size-14 items-center justify-center rounded-2xl bg-primary-soft text-primary">
              <Layers className="size-7" aria-hidden="true" />
            </span>
            <div className="space-y-2">
              <h2 className="font-display text-2xl font-bold text-ink">
                Your review deck is empty
              </h2>
              <ArText as="p" className="text-base text-ink-muted text-center">
                ابدأ بدرس وضيف كلماته، أو ضيف أي كلمة سمعتها. هنفكّرك بيها في
                الوقت المناسب عشان ما تنساهاش.
              </ArText>
            </div>
            <div className="flex flex-wrap items-center justify-center gap-2.5 pt-2">
              <Link
                href={
                  dailySummary?.pathLesson
                    ? `/learn/${dailySummary.pathLesson.unitId}`
                    : knownLevel(profile?.cefrBySkill)
                      ? "/learn?tab=path"
                      : "/start"
                }
                className={buttonVariants({ variant: "primary" })}
              >
                Start with a lesson
              </Link>
              <Button
                variant="outline"
                onClick={openQuickCapture}
                className="gap-2"
              >
                <Plus className="size-4" aria-hidden="true" />
                Add a word
              </Button>
            </div>
            <p className="text-xs text-ink-muted">
              Tip: on any reading page, tap a word and choose Save.
            </p>
          </CardContent>
        </Card>
      ) : !current ? (
        <Card className="border-primary/25 bg-gradient-to-br from-surface to-primary-soft/35 p-6 sm:p-10 text-center">
          <CardContent className="mx-auto flex max-w-md flex-col items-center gap-4 p-0">
            <span className="inline-flex size-14 items-center justify-center rounded-2xl bg-success-soft text-success">
              <CheckCircle2 className="size-7" aria-hidden="true" />
            </span>
            <div className="space-y-2">
              <h2 className="font-display text-2xl font-bold text-ink">
                {state.completedCount > 0
                  ? "Session complete!"
                  : "All caught up for now"}
              </h2>
              <ArText as="p" className="text-base text-ink-muted text-center">
                {state.completedCount > 0
                  ? `عاش! خلّصت ${state.completedCount} كروت النهاردة. الذاكرة بتثبت مع التكرار المنتظم.`
                  : isScoped
                    ? "مفيش كروت مستحقة من الدرس ده دلوقتي. تقدر تتمرن عليه كله لو عايز."
                    : "ممتاز! مفيش كروت مستحقة دلوقتي. تقدر تضيف كلمات جديدة أو تتمرن على كل الكروت."}
              </ArText>
              {state.newHeldBack > 0 && !state.practiceAll ? (
                <NewCardsWaitingNote waiting={state.newHeldBack} perDay={state.newCardsPerDay} />
              ) : null}
            </div>
            <div className="flex flex-wrap items-center justify-center gap-2.5 pt-2">
              <Button
                variant="outline"
                onClick={() => void session.load()}
                className="gap-2"
              >
                <RefreshCw className="size-4" aria-hidden="true" />
                Check again
              </Button>
              <Button
                variant="primary"
                onClick={() => void session.load(true)}
                className="gap-2"
              >
                <Layers className="size-4" aria-hidden="true" />
                {isScoped ? "Practice all of it" : "Practice All Cards"}
              </Button>
            </div>
          </CardContent>
        </Card>
      ) : (
        <div className="flex flex-col gap-4">
          {/* 3D Spring Flip Card, or the lesson of a new one */}
          <div ref={cardTop} style={{ perspective: 1200 }} className="w-full scroll-mt-24">
            {isLesson ? (
              <NewCardLesson key={current.card.id} ref={frontRef} view={current} />
            ) : (
            <motion.div
              // A forgotten card can come straight back: it must start face down, not turn over.
              key={`${current.card.id}:${state.turn}`}
              onClick={handleCardSurfaceClick}
              animate={
                prefersReducedMotion
                  ? undefined
                  : { rotateY: flipped ? 180 : 0 }
              }
              transition={
                prefersReducedMotion
                  ? { duration: 0 }
                  : { type: "spring", stiffness: 260, damping: 24, mass: 0.9 }
              }
              style={
                prefersReducedMotion
                  ? undefined
                  : { transformStyle: "preserve-3d" }
              }
              className="relative min-h-[24rem] w-full cursor-pointer"
            >
              {/* FRONT FACE */}
              {(!prefersReducedMotion || !flipped) && (
                <Card
                  ref={frontRef}
                  tabIndex={-1}
                  role="group"
                  aria-label={state.isRetry ? "One more try" : "Card"}
                  aria-hidden={flipped}
                  inert={flipped}
                  style={
                    prefersReducedMotion
                      ? undefined
                      : { backfaceVisibility: "hidden" }
                  }
                  className={cn(
                    "w-full border-border-strong/70 bg-surface p-5 sm:p-7",
                    flipped && !prefersReducedMotion
                      ? "pointer-events-none absolute inset-0"
                      : "relative",
                  )}
                >
                  {/* On a phone the card is as tall as the screen allows, so the button below stays by the thumb. */}
                  <div className="flex h-full min-h-[20rem] flex-col justify-between gap-6 focus-mode:min-h-[calc(100dvh-15.5rem-env(safe-area-inset-bottom,0px))]">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <Badge variant="primary" className="font-mono">
                          {current.vocab?.cefrLevel ??
                            current.grammar?.cefrLevel ??
                            "B2"}
                        </Badge>
                        <Badge variant="outline">
                          {current.vocab
                            ? current.vocab.type.replace("_", " ")
                            : "grammar note"}
                        </Badge>
                        {state.isRetry ? <Badge variant="accent">One more try</Badge> : null}
                        {recallKind ? (
                          <Badge variant="accent">{RECALL_KIND_LABEL[recallKind]}</Badge>
                        ) : null}
                        {!recallKind && !state.isRetry && (current.vocab?.lookupStruggleCount ?? 0) > 0 ? (
                          <Badge variant="accent" className="gap-1">
                            <Flame className="size-3" aria-hidden="true" />
                            Looked up{" "}
                            {current.vocab?.lookupStruggleCount}x
                          </Badge>
                        ) : null}
                      </div>

                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={() => session.flip(true)}
                        className="gap-1.5 text-ink-muted"
                      >
                        <RotateCw className="size-3.5" aria-hidden="true" />
                        Flip
                      </Button>
                    </div>

                    {recallKind && current.vocab ? (
                      <RecallCardFront kind={recallKind} vocab={current.vocab} />
                    ) : current.grammar ? (
                      <GrammarCardFront note={current.grammar} turn={state.timesAnswered} />
                    ) : (
                      <div className="my-auto flex flex-col items-center gap-4 text-center py-4">
                        <EnText
                          as="div"
                          className="wrap-anywhere font-display text-3xl font-bold tracking-tight text-ink sm:text-4xl text-center"
                        >
                          {current.vocab?.term ?? "Card"}
                        </EnText>

                        {current.vocab?.ipa ? (
                          <EnText className="font-mono text-sm text-ink-muted">
                            {current.vocab.ipa}
                          </EnText>
                        ) : null}

                        <div
                          data-no-flip="true"
                          className="flex flex-wrap items-center justify-center gap-2"
                        >
                          <AudioButton
                            text={
                              current.vocab?.term ?? ""
                            }
                            accent="US"
                            label="US"
                          />
                          <AudioButton
                            text={
                              current.vocab?.term ?? ""
                            }
                            accent="UK"
                            label="UK"
                            variant="outline"
                          />
                        </div>

                        {current.vocab?.sourceContexts[0]?.sentence ? (
                          <div className="mt-2 max-w-xl rounded-2xl border border-border bg-surface-muted/60 px-4 py-3">
                            <p className="mb-1 text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
                              Context hint
                            </p>
                            <EnText
                              as="p"
                              className="text-sm text-ink leading-relaxed text-center"
                            >
                              “{current.vocab.sourceContexts[0].sentence}”
                            </EnText>
                          </div>
                        ) : null}
                      </div>
                    )}
                  </div>
                </Card>
              )}

              {/* BACK FACE */}
              {(!prefersReducedMotion || flipped) && (
                <Card
                  ref={backRef}
                  tabIndex={-1}
                  role="group"
                  aria-label="Answer"
                  aria-hidden={!flipped}
                  inert={!flipped}
                  style={
                    prefersReducedMotion
                      ? undefined
                      : {
                          backfaceVisibility: "hidden",
                          transform: "rotateY(180deg)",
                        }
                  }
                  className={cn(
                    "w-full border-primary/30 bg-surface p-5 sm:p-7",
                    !flipped && !prefersReducedMotion
                      ? "pointer-events-none absolute inset-0 overflow-hidden"
                      : "relative",
                  )}
                >
                  <div className="flex flex-col gap-5">
                    {/* Header */}
                    <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border pb-4">
                      <div className="flex flex-wrap items-center gap-2.5">
                        <EnText className="wrap-anywhere font-display text-xl font-bold text-ink">
                          {current.vocab?.term ?? current.grammar?.title}
                        </EnText>
                        {current.vocab?.ipa ? (
                          <EnText className="font-mono text-xs text-ink-muted">
                            {current.vocab.ipa}
                          </EnText>
                        ) : null}
                        <Badge variant="primary" className="font-mono">
                          {current.vocab?.cefrLevel ??
                            current.grammar?.cefrLevel ??
                            "B2"}
                        </Badge>
                      </div>

                      <div
                        data-no-flip="true"
                        className="flex flex-wrap items-center gap-1.5"
                      >
                        <AudioButton
                          text={
                            current.vocab?.term ?? current.grammar?.title ?? ""
                          }
                          accent="US"
                          label="US"
                          size="sm"
                        />
                        <AudioButton
                          text={
                            current.vocab?.term ?? current.grammar?.title ?? ""
                          }
                          accent="UK"
                          label="UK"
                          size="sm"
                          variant="outline"
                        />
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          onClick={() => session.flip(false)}
                          className="gap-1 text-ink-muted"
                        >
                          <RotateCw className="size-3.5" aria-hidden="true" />
                          Front
                        </Button>
                      </div>
                    </div>

                    {current.vocab ? (
                      <>
                        {/* Primary Egyptian Arabic Meaning */}
                        <div className="rounded-2xl border border-primary/25 bg-primary-soft/55 p-4">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-[11px] font-semibold uppercase tracking-wider text-primary">
                              المعنى الأساسي بالمصري
                            </span>
                            <Button
                              variant="ghost"
                              size="icon"
                              className="-my-2 -mr-2 shrink-0 text-ink-muted"
                              aria-label={`Edit ${current.vocab.term}`}
                              // A card being rated is about to leave the screen.
                              disabled={submitting}
                              onClick={() => setEditing(current.vocab ?? null)}
                            >
                              <Pencil className="size-4" aria-hidden="true" />
                            </Button>
                          </div>
                          {current.vocab.primaryMeaningAr ? (
                            <ArText
                              as="p"
                              className="mt-1 text-xl font-bold text-ink sm:text-2xl"
                            >
                              {current.vocab.primaryMeaningAr}
                            </ArText>
                          ) : (
                            <PendingExplanation />
                          )}
                          {current.vocab.nuanceAr ? (
                            <ArText
                              as="p"
                              className="mt-2 text-sm text-ink-muted"
                            >
                              {current.vocab.nuanceAr}
                            </ArText>
                          ) : null}
                        </div>

                        {/* Mnemonic */}
                        {current.vocab.mnemonicAr ? (
                          <div className="rounded-2xl border border-accent/30 bg-accent-soft/65 p-4">
                            <div className="flex items-center gap-1.5 text-xs font-semibold text-accent-ink">
                              <Sparkles
                                className="size-3.5"
                                aria-hidden="true"
                              />
                              <span>Memory Hook · حيلة للحفظ</span>
                            </div>
                            <ArText as="p" className="mt-1 text-sm text-ink">
                              {current.vocab.mnemonicAr}
                            </ArText>
                          </div>
                        ) : null}

                        {/* All Other Common Meanings */}
                        {current.vocab.allMeanings.length > 0 ? (
                          <div className="space-y-2.5">
                            <h3 className="text-xs font-semibold uppercase tracking-wider text-ink-muted">
                              All Meanings &amp; Parts of Speech
                            </h3>
                            <div className="grid gap-2.5 sm:grid-cols-2">
                              {current.vocab.allMeanings.map((m, idx) => (
                                <div
                                  key={`${m.partOfSpeech}-${idx}`}
                                  className="rounded-xl border border-border bg-surface-muted/50 p-3.5"
                                >
                                  <Badge variant="outline" className="mb-1.5">
                                    {m.partOfSpeech}
                                  </Badge>
                                  <ArText
                                    as="p"
                                    className="text-sm font-semibold text-ink"
                                  >
                                    {m.meaningAr}
                                  </ArText>
                                  {m.nuanceAr ? (
                                    <ArText
                                      as="p"
                                      className="mt-1 text-xs text-ink-muted"
                                    >
                                      {m.nuanceAr}
                                    </ArText>
                                  ) : null}
                                </div>
                              ))}
                            </div>
                          </div>
                        ) : null}

                        {/* Real Examples with Audio + InteractiveText */}
                        {current.vocab.examples.length > 0 ? (
                          <div data-no-flip="true" className="space-y-2.5">
                            <h3 className="text-xs font-semibold uppercase tracking-wider text-ink-muted">
                              Real-Life Examples
                            </h3>
                            <div className="space-y-2.5">
                              {current.vocab.examples.map((ex, idx) => (
                                <div
                                  key={`${idx}-${ex.sentenceEn.slice(0, 16)}`}
                                  className="rounded-xl border border-border bg-surface-muted/40 p-3.5"
                                >
                                  <div className="flex items-start justify-between gap-2">
                                    <InteractiveText
                                      text={ex.sentenceEn}
                                      sourceType="fsrs_example"
                                      className="text-sm leading-relaxed"
                                    />
                                    <AudioButton
                                      text={ex.sentenceEn}
                                      accent="US"
                                      label=""
                                      size="sm"
                                      variant="ghost"
                                    />
                                  </div>
                                  <ArText
                                    as="p"
                                    className="mt-1.5 text-xs text-ink-muted"
                                  >
                                    {ex.meaningAr}
                                  </ArText>
                                </div>
                              ))}
                            </div>
                          </div>
                        ) : null}

                        {/* Original Source Contexts */}
                        {current.vocab.sourceContexts.length > 0 ? (
                          <div className="space-y-2">
                            <h3 className="text-xs font-semibold uppercase tracking-wider text-ink-muted">
                              Original Contexts ({current.vocab.sourceContexts.length})
                            </h3>
                            <ul className="space-y-2">
                              {current.vocab.sourceContexts.map((ctx, idx) => (
                                <li
                                  key={`${idx}-${ctx.capturedAt}`}
                                  className="rounded-xl border border-border/80 bg-canvas px-3.5 py-2.5 text-xs"
                                >
                                  <EnText as="p" className="text-ink">
                                    “{ctx.sentence}”
                                  </EnText>
                                  <div className="mt-1 flex flex-wrap items-center gap-2 text-[11px] text-ink-muted">
                                    <span className="font-mono">
                                      {ctx.sourceType}
                                    </span>
                                    {ctx.timestampSec !== undefined ? (
                                      <span>· @{ctx.timestampSec}s</span>
                                    ) : null}
                                  </div>
                                </li>
                              ))}
                            </ul>
                          </div>
                        ) : null}
                      </>
                    ) : current.grammar ? (
                      <>
                        <div className="rounded-2xl border border-primary/25 bg-primary-soft/55 p-4">
                          <span className="text-[11px] font-semibold uppercase tracking-wider text-primary">
                            شرح القاعدة
                          </span>
                          {containsArabic(current.grammar.explanationAr) ? (
                            <ArText
                              as="p"
                              className="mt-1.5 whitespace-pre-line text-base text-ink"
                            >
                              {current.grammar.explanationAr}
                            </ArText>
                          ) : (
                            <EnText
                              as="p"
                              className="mt-1.5 whitespace-pre-line text-base text-ink"
                            >
                              {current.grammar.explanationAr}
                            </EnText>
                          )}
                        </div>

                        {current.grammar.commonMistakesAr.trim() ? (
                          <div className="rounded-2xl border border-danger/25 bg-danger-soft/55 p-4">
                            <span className="text-[11px] font-semibold uppercase tracking-wider text-danger">
                              أخطاء شائعة للمتحدثين بالعربي
                            </span>
                            <ArText as="p" className="mt-1.5 text-sm text-ink">
                              {current.grammar.commonMistakesAr}
                            </ArText>
                          </div>
                        ) : null}

                        {current.grammar.examples.length > 0 ? (
                          <div data-no-flip="true" className="space-y-2">
                            {examplesFrom(current.grammar, state.timesAnswered).map((ex, idx) => (
                              <div
                                key={`${idx}-${ex.sentenceEn.slice(0, 14)}`}
                                className="rounded-xl border border-border bg-surface-muted/40 p-3.5"
                              >
                                <div className="flex items-start justify-between gap-2">
                                  <InteractiveText
                                    text={ex.sentenceEn}
                                    sourceType="fsrs_grammar"
                                    className="text-sm leading-relaxed"
                                  />
                                  <AudioButton
                                    text={ex.sentenceEn}
                                    accent="US"
                                    label=""
                                    size="sm"
                                    variant="ghost"
                                  />
                                </div>
                                {ex.meaningAr ? (
                                  <ArText
                                    as="p"
                                    className="mt-1 text-xs text-ink-muted"
                                  >
                                    {ex.meaningAr}
                                  </ArText>
                                ) : null}
                              </div>
                            ))}
                          </div>
                        ) : null}
                      </>
                    ) : null}
                  </div>
                </Card>
              )}
            </motion.div>
            )}
          </div>

          {/* Always on screen, however long the card is: show the answer, then rate it */}
          <div
            className={cn(
              "sticky z-30 rounded-2xl border border-border bg-surface/95 p-2.5 shadow-lg backdrop-blur-md",
              "bottom-[calc(0.75rem+env(safe-area-inset-bottom,0px))] md:bottom-4",
            )}
          >
            {isLesson ? (
              <Button
                type="button"
                variant="primary"
                size="lg"
                onClick={(event) => {
                  // A double click must not finish the next new card's lesson too.
                  if (event.detail < 2) session.finishLesson();
                }}
                className="min-h-14 w-full gap-2"
              >
                Got it, ask me later
                <span className="hidden font-mono text-xs opacity-70 md:inline">[Space]</span>
              </Button>
            ) : flipped ? (
              <div role="group" aria-label="How well did you remember it?" className="grid grid-cols-4 gap-2">
                {RATING_BUTTONS.map((btn) => (
                  <button
                    key={btn.key}
                    type="button"
                    disabled={submitting}
                    onClick={() => void session.rate(btn.key)}
                    className={cn(
                      "flex min-h-14 cursor-pointer flex-col items-center justify-center rounded-xl border px-1.5 py-2 transition-colors",
                      "disabled:cursor-not-allowed disabled:opacity-45",
                      btn.tone,
                    )}
                  >
                    <span className="text-sm font-semibold">
                      {btn.label}{" "}
                      <span className="hidden sm:inline font-mono text-[11px] opacity-70">
                        [{btn.shortcut}]
                      </span>
                    </span>
                    <span className="font-mono text-xs opacity-90">
                      {current.previewIntervals[btn.key]}
                    </span>
                  </button>
                ))}
              </div>
            ) : (
              <Button
                type="button"
                variant="primary"
                size="lg"
                onClick={() => session.flip(true)}
                className="min-h-14 w-full gap-2"
              >
                <RotateCw className="size-4" aria-hidden="true" />
                {recallKind ? RECALL_FLIP_LABEL[recallKind] : current.grammar ? "Show the rule" : "Show the meaning"}
                <span className="hidden font-mono text-xs opacity-70 md:inline">[Space]</span>
              </Button>
            )}
          </div>
        </div>
      )}

      <EditWordSheet item={editing} onClose={(closed) => setEditing((open) => (open?.id === closed.id ? null : open))} onSaved={handleWordEdited} />
    </div>
  );
}
