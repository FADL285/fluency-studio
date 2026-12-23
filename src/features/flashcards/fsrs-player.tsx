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
} from "lucide-react";
import { toast } from "sonner";
import { AudioButton } from "@/components/interactive-text/audio-button";
import { InteractiveText } from "@/components/interactive-text/interactive-text";
import { ArText, EnText } from "@/components/layout/bidi-text";
import { PendingExplanation } from "@/components/layout/pending-explanation";
import { useStudioSession } from "@/components/layout/studio-session";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import {
  cacheDueCards,
  enqueueOfflineReview,
  getCachedDueCards,
  getPendingOfflineReviews,
  removeCachedDueCard,
  syncPendingReviews,
} from "@/lib/fsrs/offline-db";
import { containsArabic } from "@/lib/courses/parse";
import { isVocabSiblingType } from "@/lib/fsrs/siblings";
import { EditWordSheet } from "./edit-word-sheet";
import {
  RECALL_FLIP_LABEL,
  RECALL_KIND_LABEL,
  RecallCardFront,
} from "./recall-card-front";
import {
  DEFAULT_REVIEW_SETTINGS,
  rememberDeviceTimeZone,
} from "@/lib/fsrs/daily-limit";
import type { FsrsDueCardView, FsrsRatingKey, VocabItemDto } from "@/lib/types/domain";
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

export interface FsrsReviewScope {
  lessonId?: string;
  courseId?: string;
}

export interface FsrsPlayerProps {
  onReviewCompleted?: () => void;
  /** Limit the session to one lesson's or course's cards. */
  scope?: FsrsReviewScope;
  /** Receives the lesson/course title once a scoped session loads. */
  onScopeLabel?: (label: string) => void;
}

const SESSION_SIZE_STORAGE_KEY = "fs_review_session_size";

function readSavedSessionSize(): number | null {
  try {
    const value = Number(window.localStorage.getItem(SESSION_SIZE_STORAGE_KEY));
    return Number.isInteger(value) && value > 0 ? value : null;
  } catch {
    return null;
  }
}

interface CardsPacing {
  newHeldBack: number;
  newCardsPerDay: number | null;
  sessionSize: number;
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

function buildCardsQuery(includeAll: boolean, scope?: FsrsReviewScope): string {
  const params = new URLSearchParams();
  if (includeAll) params.set("includeAll", "true");
  if (scope?.lessonId) params.set("lessonId", scope.lessonId);
  else if (scope?.courseId) params.set("courseId", scope.courseId);
  const query = params.toString();
  return query ? `?${query}` : "";
}

export function FsrsPlayer({ onReviewCompleted, scope, onScopeLabel }: FsrsPlayerProps) {
  const prefersReducedMotion = useReducedMotion();
  const { userId, openQuickCapture } = useStudioSession();
  const userScopeId = userId ?? "demo-learner-local";

  const [queue, setQueue] = React.useState<FsrsDueCardView[]>([]);
  const [completedCount, setCompletedCount] = React.useState(0);
  const [flipped, setFlipped] = React.useState(false);
  const [editing, setEditing] = React.useState<VocabItemDto | null>(null);
  const [loading, setLoading] = React.useState(true);
  const [submitting, setSubmitting] = React.useState(false);
  const [usingOfflineCache, setUsingOfflineCache] = React.useState(false);
  const [practiceAllMode, setPracticeAllMode] = React.useState(false);
  // Total cards the learner owns; null while unknown (e.g. offline cache).
  const [deckSize, setDeckSize] = React.useState<number | null>(null);

  const [isOnline, setIsOnline] = React.useState<boolean>(true);
  const [pendingCount, setPendingCount] = React.useState(0);
  const [syncing, setSyncing] = React.useState(false);

  const cardShownAtRef = React.useRef<number>(0);
  const sessionSizeRef = React.useRef<number>(DEFAULT_REVIEW_SETTINGS.sessionSize);

  // Only the latest card load may update the queue (an older due-only load can finish last).
  const loadSeqRef = React.useRef(0);
  const [loadError, setLoadError] = React.useState<string | null>(null);
  // Short sessions: the due queue is worked through in chunks of `sessionSize` cards,
  // with a break screen between chunks so a long queue never feels endless.
  const [sessionSize, setSessionSize] = React.useState(DEFAULT_REVIEW_SETTINGS.sessionSize);
  const [chunkTotal, setChunkTotal] = React.useState(0);
  const [chunkDone, setChunkDone] = React.useState(0);
  // Due new cards the daily limit held back for the next days.
  const [newHeldBack, setNewHeldBack] = React.useState(0);
  const [newCardsPerDay, setNewCardsPerDay] = React.useState<number | null>(null);
  const scopeLessonId = scope?.lessonId;
  const scopeCourseId = scope?.courseId;
  const isScoped = Boolean(scopeLessonId || scopeCourseId);

  const fetchCardsSnapshot = React.useCallback(
    async (includeAll = false) => {
      try {
        rememberDeviceTimeZone();
        const res = await fetch(
          `/api/fsrs/cards${buildCardsQuery(includeAll, {
            lessonId: scopeLessonId,
            courseId: scopeCourseId,
          })}`,
        );
        if (res.status === 401 || res.status === 403) {
          return {
            cards: [],
            offline: false,
            totalCards: null,
            error: "Sign in to load your review cards.",
            pacing: null,
          };
        }
        if (isScoped && res.status === 404) {
          return {
            cards: [],
            offline: false,
            totalCards: null,
            error: "This lesson or course doesn't exist anymore.",
            pacing: null,
          };
        }
        if (!res.ok) {
          throw new Error(`HTTP ${res.status}`);
        }
        const data = (await res.json()) as {
          userId?: string;
          dueCards?: FsrsDueCardView[];
          totalCards?: number;
          scopeLabel?: string;
          newHeldBack?: number;
          newCardsPerDay?: number;
          sessionSize?: number;
        };
        if (data.scopeLabel) onScopeLabel?.(data.scopeLabel);
        const cards = data.dueCards ?? [];
        const totalCards =
          typeof data.totalCards === "number" ? data.totalCards : null;
        // The offline cache holds the full due queue, so scoped sessions skip it.
        // If another account signed in from a second tab, these cards aren't this user's.
        if (!includeAll && !isScoped && data.userId === userScopeId) {
          await cacheDueCards(cards, userScopeId);
        }
        const pacing: CardsPacing = {
          newHeldBack: data.newHeldBack ?? 0,
          newCardsPerDay: data.newCardsPerDay ?? null,
          sessionSize: data.sessionSize ?? DEFAULT_REVIEW_SETTINGS.sessionSize,
        };
        return { cards, offline: false, totalCards, error: null, pacing };
      } catch {
        if (isScoped) {
          return {
            cards: [],
            offline: false,
            totalCards: null,
            error: "Couldn't load these cards. Check your connection and try again.",
            pacing: null,
          };
        }
        const cached = await getCachedDueCards(userScopeId);
        return { cards: cached, offline: true, totalCards: null, error: null, pacing: null };
      }
    },
    [isScoped, onScopeLabel, scopeCourseId, scopeLessonId, userScopeId],
  );

  const applyCardsSnapshot = React.useCallback(
    (
      cards: FsrsDueCardView[],
      offline: boolean,
      totalCards: number | null = null,
      error: string | null = null,
      pacing: CardsPacing | null = null,
    ) => {
      setLoadError(error);
      // Offline copies carry no pacing; use what the last online load saved.
      const size = pacing?.sessionSize ?? readSavedSessionSize() ?? sessionSizeRef.current;
      if (!pacing) setSessionSize(size);
      if (pacing) {
        sessionSizeRef.current = pacing.sessionSize;
        try {
          window.localStorage.setItem(SESSION_SIZE_STORAGE_KEY, String(pacing.sessionSize));
        } catch {
          // Storage may be unavailable (private mode); the size still applies this visit.
        }
        setSessionSize(pacing.sessionSize);
        setNewHeldBack(pacing.newHeldBack);
        setNewCardsPerDay(pacing.newCardsPerDay);
      }
      setChunkTotal(Math.min(size, cards.length));
      setChunkDone(0);
      setDeckSize(totalCards);
      setQueue(cards);
      setCompletedCount(0);
      setFlipped(false);
      setUsingOfflineCache(offline);
      cardShownAtRef.current = Date.now();
      setLoading(false);
    },
    [],
  );

  const loadCards = React.useCallback(
    async (includeAll = false) => {
      const seq = ++loadSeqRef.current;
      setLoading(true);
      setPracticeAllMode(includeAll);
      const { cards, offline, totalCards, error, pacing } = await fetchCardsSnapshot(includeAll);
      if (seq !== loadSeqRef.current) return;
      applyCardsSnapshot(cards, offline, totalCards, error, pacing);
    },
    [applyCardsSnapshot, fetchCardsSnapshot],
  );

  const refreshPendingCount = React.useCallback(async () => {
    const pending = await getPendingOfflineReviews(userScopeId);
    setPendingCount(pending.length);
  }, [userScopeId]);

  const handleSyncPending = React.useCallback(
    async (silent = false) => {
      if (syncing) return;
      setSyncing(true);
      try {
        const result = await syncPendingReviews("/api/fsrs/sync", userScopeId);
        await refreshPendingCount();
        if (result.syncedCount > 0 && result.failedCount > 0) {
          toast.warning(
            `Synced ${result.syncedCount} review${result.syncedCount === 1 ? "" : "s"}, but ${result.failedCount} could not be resolved and stayed queued.`,
          );
          if (typeof window !== "undefined") {
            window.dispatchEvent(
              new CustomEvent("fluency:vocab-updated", {
                detail: { source: "fsrs-player" },
              }),
            );
          }
          await loadCards(practiceAllMode);
        } else if (result.syncedCount > 0) {
          toast.success(
            `Synced ${result.syncedCount} offline review${result.syncedCount === 1 ? "" : "s"}.`,
          );
          if (typeof window !== "undefined") {
            window.dispatchEvent(
              new CustomEvent("fluency:vocab-updated", {
                detail: { source: "fsrs-player" },
              }),
            );
          }
          await loadCards(practiceAllMode);
        } else if (!silent && result.failedCount > 0) {
          toast.error(
            `${result.failedCount} queued review${result.failedCount === 1 ? "" : "s"} could not be synced yet.`,
          );
        } else if (!silent) {
          toast.success("Offline queue is already up to date.");
        }
      } finally {
        setSyncing(false);
      }
    },
    [loadCards, practiceAllMode, refreshPendingCount, syncing, userScopeId],
  );

  // Initial load. Kept apart from the listener effect below, whose callbacks change
  // with practice mode; re-running this would start a due-only load over "practice all".
  React.useEffect(() => {
    let active = true;

    const seq = ++loadSeqRef.current;
    void fetchCardsSnapshot(false).then(({ cards, offline, totalCards, error, pacing }) => {
      if (!active || seq !== loadSeqRef.current) return;
      applyCardsSnapshot(cards, offline, totalCards, error, pacing);
    });
    void getPendingOfflineReviews(userScopeId).then((pending) => {
      if (!active) return;
      setPendingCount(pending.length);
    });

    return () => {
      active = false;
    };
  }, [applyCardsSnapshot, fetchCardsSnapshot, userScopeId]);

  React.useEffect(() => {
    const syncOnlineState = () => {
      setIsOnline(typeof navigator !== "undefined" ? navigator.onLine : true);
    };
    syncOnlineState();

    const handleOnline = () => {
      setIsOnline(true);
      void handleSyncPending(true);
    };
    const handleOffline = () => {
      setIsOnline(false);
    };
    const handleVocabUpdated = (event: Event) => {
      if (isSelfFsrsUpdateEvent(event)) return;
      void loadCards(false);
    };

    window.addEventListener("online", handleOnline);
    window.addEventListener("offline", handleOffline);
    window.addEventListener("fluency:vocab-updated", handleVocabUpdated);

    return () => {
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("offline", handleOffline);
      window.removeEventListener("fluency:vocab-updated", handleVocabUpdated);
    };
  }, [handleSyncPending, loadCards]);

  // Between chunks the learner gets a break screen instead of the next card.
  const onBreak = queue.length > 0 && chunkTotal > 0 && chunkDone >= chunkTotal;
  const current = onBreak ? null : (queue[0] ?? null);

  const startNextChunk = React.useCallback(() => {
    setChunkTotal(Math.min(sessionSize, queue.length));
    setChunkDone(0);
    setFlipped(false);
    cardShownAtRef.current = Date.now();
  }, [queue.length, sessionSize]);

  // Recall cards (Arabic -> English, listening) hide the English word on the front.
  const recallKind =
    current?.vocab && isVocabSiblingType(current.card.itemType)
      ? current.card.itemType
      : null;

  const handleRate = React.useCallback(
    async (rating: FsrsRatingKey) => {
      if (!current || submitting) return;
      setSubmitting(true);

      const durationMs = Math.max(
        500,
        Math.min(300_000, Date.now() - cardShownAtRef.current),
      );
      const cardId = current.card.id;
      // One time for this rating, online or queued, so the server can tell a retry apart.
      const reviewedAt = new Date().toISOString();
      let queuedOffline = false;

      try {
        if (typeof navigator !== "undefined" && !navigator.onLine) {
          throw new Error("Offline");
        }

        const response = await fetch("/api/fsrs/review", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ cardId, rating, durationMs, reviewedAt }),
        });

        if (!response.ok) {
          if (response.status >= 500) {
            throw new Error("Server error");
          }
          const errBody = (await response.json().catch(() => null)) as {
            error?: string;
          } | null;
          toast.error(errBody?.error || "Could not record review.");
          setSubmitting(false);
          return;
        }
      } catch {
        try {
          await enqueueOfflineReview({
            userId: userScopeId,
            cardId,
            rating,
            reviewedAt,
            durationMs,
          });
        } catch {
          // Neither the server nor offline storage took the review: keep the card so it can be rated again.
          toast.error("Could not save this review. Check your connection and try again.");
          setSubmitting(false);
          return;
        }
        queuedOffline = true;
        await refreshPendingCount().catch(() => undefined);
      }

      const remaining = queue.slice(1);
      setQueue(remaining);
      setCompletedCount((prev) => prev + 1);
      setChunkDone((prev) => prev + 1);
      setFlipped(false);
      cardShownAtRef.current = Date.now();
      // The review is already recorded; a browser storage failure must not block the next card.
      if (!isScoped && !practiceAllMode) {
        await cacheDueCards(remaining, userScopeId).catch(() => undefined);
      } else {
        // Keep the full cached deck, but drop the card that was just reviewed.
        await removeCachedDueCard(cardId, userScopeId).catch(() => undefined);
      }

      if (queuedOffline) {
        toast.message("Saved to offline queue — will sync automatically online.");
      }

      onReviewCompleted?.();
      if (typeof window !== "undefined") {
        window.dispatchEvent(
          new CustomEvent("fluency:vocab-updated", { detail: { source: "fsrs-player" } }),
        );
      }
      setSubmitting(false);
    },
    [
      current,
      isScoped,
      onReviewCompleted,
      practiceAllMode,
      queue,
      refreshPendingCount,
      submitting,
      userScopeId,
    ],
  );

  // Keyboard shortcuts: Space to flip, 1-4 to rate when flipped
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

      if (!current) return;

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
        setFlipped(true);
        return;
      }

      if (flipped && !submitting) {
        if (event.key === "1") void handleRate("again");
        else if (event.key === "2") void handleRate("hard");
        else if (event.key === "3") void handleRate("good");
        else if (event.key === "4") void handleRate("easy");
      }
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [current, flipped, handleRate, submitting]);

  // Correct the word in place: reloading the queue would flip the card and restart the session.
  const handleWordEdited = (item: VocabItemDto) => {
    setQueue((prev) =>
      prev.map((view) => (view.vocab?.id === item.id ? { ...view, vocab: item } : view)),
    );
    window.dispatchEvent(
      new CustomEvent("fluency:vocab-updated", { detail: { source: "fsrs-player" } }),
    );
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
    setFlipped((prev) => !prev);
  };

  const statusLabel = !isOnline
    ? pendingCount > 0
      ? `Offline · ${pendingCount} Queued`
      : "Offline Mode"
    : pendingCount > 0
      ? `Online · ${pendingCount} Pending Sync`
      : "Online · Queue Synced";

  return (
    <div className="flex flex-col gap-5">
      {/* Sync status: only shown when there is something to act on */}
      {!isOnline || pendingCount > 0 || usingOfflineCache || practiceAllMode ? (
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-border bg-surface p-4">
        <div className="flex flex-wrap items-center gap-2.5">
          <Badge
            variant={!isOnline ? "accent" : pendingCount > 0 ? "primary" : "success"}
            className="gap-1.5 px-3 py-1"
          >
            {isOnline ? (
              <Wifi className="size-3.5" aria-hidden="true" />
            ) : (
              <CloudOff className="size-3.5" aria-hidden="true" />
            )}
            <span>{statusLabel}</span>
          </Badge>

          {usingOfflineCache ? (
            <Badge variant="outline" className="text-[11px]">
              Saved offline copy
            </Badge>
          ) : null}

          {practiceAllMode ? (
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
            onClick={() => void handleSyncPending(false)}
            disabled={syncing}
            className="gap-1.5"
          >
            <RefreshCw
              className={cn("size-3.5", syncing && "animate-spin")}
              aria-hidden="true"
            />
            Sync Pending{pendingCount > 0 ? ` (${pendingCount})` : ""}
          </Button>
        </div>
      </div>
      ) : null}

      {chunkTotal > 0 && !onBreak && current ? (
        <div className="space-y-1.5">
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

      {loading ? (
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
              <Button variant="primary" onClick={startNextChunk} className="gap-2">
                <RotateCw className="size-4" aria-hidden="true" />
                Keep going ({Math.min(sessionSize, queue.length)} more)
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
      ) : !current && loadError ? (
        <Card className="p-6 sm:p-10 text-center">
          <CardContent className="mx-auto flex max-w-md flex-col items-center gap-3 p-0">
            <p className="text-sm text-ink-muted">{loadError}</p>
            <Button variant="outline" onClick={() => void loadCards(practiceAllMode)} className="gap-2">
              <RefreshCw className="size-4" aria-hidden="true" />
              Try again
            </Button>
          </CardContent>
        </Card>
      ) : !current && isScoped && deckSize === 0 && completedCount === 0 ? (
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
      ) : !current && deckSize === 0 && completedCount === 0 ? (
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
                ضيف أي كلمة أو تعبير سمعته أو قريته، وهنعملك منه كارت بالمعنى
                بالمصري والنطق، ونفكّرك بيه في الوقت المناسب عشان ما تنساهوش.
              </ArText>
            </div>
            <div className="flex flex-wrap items-center justify-center gap-2.5 pt-2">
              <Button
                variant="primary"
                onClick={openQuickCapture}
                className="gap-2"
              >
                <Plus className="size-4" aria-hidden="true" />
                Add your first word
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
                {completedCount > 0
                  ? "Session complete!"
                  : "All caught up for now"}
              </h2>
              <ArText as="p" className="text-base text-ink-muted text-center">
                {completedCount > 0
                  ? `عاش! خلّصت ${completedCount} كروت النهاردة. الذاكرة بتثبت مع التكرار المنتظم.`
                  : isScoped
                    ? "مفيش كروت مستحقة من الدرس ده دلوقتي. تقدر تتمرن عليه كله لو عايز."
                    : "ممتاز! مفيش كروت مستحقة دلوقتي. تقدر تضيف كلمات جديدة أو تتمرن على كل الكروت."}
              </ArText>
              {newHeldBack > 0 && !practiceAllMode ? (
                <NewCardsWaitingNote waiting={newHeldBack} perDay={newCardsPerDay} />
              ) : null}
            </div>
            <div className="flex flex-wrap items-center justify-center gap-2.5 pt-2">
              <Button
                variant="outline"
                onClick={() => void loadCards(false)}
                className="gap-2"
              >
                <RefreshCw className="size-4" aria-hidden="true" />
                Check again
              </Button>
              <Button
                variant="primary"
                onClick={() => void loadCards(true)}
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
          {/* 3D Spring Flip Card */}
          <div style={{ perspective: 1200 }} className="w-full">
            <motion.div
              key={current.card.id}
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
                  <div className="flex h-full min-h-[20rem] flex-col justify-between gap-6">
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
                        {recallKind ? (
                          <Badge variant="accent">{RECALL_KIND_LABEL[recallKind]}</Badge>
                        ) : null}
                        {!recallKind && (current.vocab?.lookupStruggleCount ?? 0) > 0 ? (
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
                        onClick={() => setFlipped(true)}
                        className="gap-1.5 text-ink-muted"
                      >
                        <RotateCw className="size-3.5" aria-hidden="true" />
                        Flip
                      </Button>
                    </div>

                    {recallKind && current.vocab ? (
                      <RecallCardFront kind={recallKind} vocab={current.vocab} />
                    ) : (
                      <div className="my-auto flex flex-col items-center gap-4 text-center py-4">
                        <EnText
                          as="div"
                          className="font-display text-3xl font-bold tracking-tight text-ink sm:text-4xl text-center"
                        >
                          {current.vocab?.term ?? current.grammar?.title ?? "Card"}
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
                              current.vocab?.term ?? current.grammar?.title ?? ""
                            }
                            accent="US"
                            label="US"
                          />
                          <AudioButton
                            text={
                              current.vocab?.term ?? current.grammar?.title ?? ""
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

                    <div className="flex items-center justify-center pt-2">
                      <Button
                        type="button"
                        variant="soft"
                        size="lg"
                        onClick={() => setFlipped(true)}
                        className="w-full max-w-sm gap-2"
                      >
                        <RotateCw className="size-4" aria-hidden="true" />
                        {recallKind
                          ? RECALL_FLIP_LABEL[recallKind]
                          : "Show Egyptian Arabic Meaning (Space)"}
                      </Button>
                    </div>
                  </div>
                </Card>
              )}

              {/* BACK FACE */}
              {(!prefersReducedMotion || flipped) && (
                <Card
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
                        <EnText className="font-display text-xl font-bold text-ink">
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
                          onClick={() => setFlipped(false)}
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
                              // A rating in progress replaces the queue and would drop the edit.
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
                            {current.grammar.examples.map((ex, idx) => (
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
          </div>

          {/* 4-Rating Action Bar */}
          <Card className="border-border bg-surface p-4">
            <div className="mb-2.5 flex items-center justify-between text-xs text-ink-muted">
              <span>
                {flipped
                  ? "How well did you remember it?"
                  : "Flip the card first to test recall, then rate"}
              </span>
              <span className="hidden sm:inline font-mono">
                Keys: 1–4
              </span>
            </div>
            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
              {RATING_BUTTONS.map((btn) => (
                <button
                  key={btn.key}
                  type="button"
                  disabled={!flipped || submitting}
                  onClick={() => void handleRate(btn.key)}
                  className={cn(
                    "flex min-h-14 cursor-pointer flex-col items-center justify-center rounded-xl border px-3 py-2 transition-colors",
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
          </Card>
        </div>
      )}

      <EditWordSheet item={editing} onClose={(closed) => setEditing((open) => (open?.id === closed.id ? null : open))} onSaved={handleWordEdited} />
    </div>
  );
}
