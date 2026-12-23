"use client";

import * as React from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { toast } from "sonner";
import {
  BookmarkPlus,
  CheckCircle2,
  Dumbbell,
  HelpCircle,
  Layers,
  Loader2,
  RefreshCw,
  Send,
  Sparkles,
} from "lucide-react";
import { AudioButton } from "@/components/interactive-text/audio-button";
import { ArText, EnText } from "@/components/layout/bidi-text";
import { useStudioSession } from "@/components/layout/studio-session";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Drawer,
  DrawerContent,
  DrawerDescription,
  DrawerFooter,
  DrawerHeader,
  DrawerTitle,
} from "@/components/ui/drawer";
import { Input } from "@/components/ui/input";
import type {
  CaptureResponse,
  HighlightActionResponse,
} from "@/lib/types/domain";
import { cn, inferVocabType, normalizePracticeText } from "@/lib/utils";

export type HighlightActionType = "ask_ai" | "more_examples" | "practice_now";

export interface SelectionRect {
  top: number;
  left: number;
  width: number;
  bottom: number;
}

export interface HighlightActionBarProps {
  rect: SelectionRect | null;
  onAction: (action: HighlightActionType) => void;
}

export function HighlightActionBar({
  rect,
  onAction,
}: HighlightActionBarProps) {
  const prefersReducedMotion = useReducedMotion();
  const toolbarRef = React.useRef<HTMLDivElement>(null);

  const positionStyle = React.useMemo<React.CSSProperties | null>(() => {
    if (!rect || typeof window === "undefined") return null;

    const estimatedWidth = 316;
    const centerX = rect.left + rect.width / 2;
    const clampedLeft = Math.max(
      estimatedWidth / 2 + 12,
      Math.min(centerX, window.innerWidth - estimatedWidth / 2 - 12),
    );
    const showBelow = rect.top < 120;
    const topPos = showBelow ? rect.bottom + 10 : rect.top - 54;

    return {
      top: Math.max(72, Math.min(topPos, window.innerHeight - 68)),
      left: clampedLeft,
      transform: "translateX(-50%)",
    };
  }, [rect]);

  const handleKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    if (!toolbarRef.current) return;
    const buttons = Array.from(
      toolbarRef.current.querySelectorAll<HTMLButtonElement>("button"),
    );
    const idx = buttons.findIndex((b) => b === document.activeElement);
    if (idx === -1) return;

    if (event.key === "ArrowRight") {
      event.preventDefault();
      buttons[(idx + 1) % buttons.length]?.focus();
    } else if (event.key === "ArrowLeft") {
      event.preventDefault();
      buttons[(idx - 1 + buttons.length) % buttons.length]?.focus();
    } else if (event.key === "Home") {
      event.preventDefault();
      buttons[0]?.focus();
    } else if (event.key === "End") {
      event.preventDefault();
      buttons[buttons.length - 1]?.focus();
    }
  };

  return (
    <AnimatePresence>
      {rect && positionStyle ? (
        <motion.div
          ref={toolbarRef}
          role="toolbar"
          aria-label="Selection actions"
          onKeyDown={handleKeyDown}
          onMouseDown={(e) => {
            // Preserve browser text selection when clicking toolbar buttons
            e.preventDefault();
          }}
          onPointerDown={(e) => e.stopPropagation()}
          initial={
            prefersReducedMotion
              ? { opacity: 0 }
              : { opacity: 0, y: 6, scale: 0.96 }
          }
          animate={
            prefersReducedMotion
              ? { opacity: 1 }
              : { opacity: 1, y: 0, scale: 1 }
          }
          exit={
            prefersReducedMotion
              ? { opacity: 0 }
              : { opacity: 0, y: 4, scale: 0.97 }
          }
          transition={
            prefersReducedMotion
              ? { duration: 0 }
              : { type: "spring", stiffness: 460, damping: 32 }
          }
          style={positionStyle}
          className={cn(
            "fixed z-50 flex items-center gap-1 rounded-full border border-border-strong",
            "bg-surface/96 p-1.5 shadow-xl backdrop-blur-md",
          )}
        >
          <button
            type="button"
            onClick={() => onAction("ask_ai")}
            className="inline-flex min-h-9 cursor-pointer items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold text-ink transition-colors hover:bg-primary-soft hover:text-primary [@media(pointer:coarse)]:min-h-11"
          >
            <HelpCircle className="size-3.5 text-primary" aria-hidden="true" />
            Ask AI
          </button>

          <span
            role="separator"
            aria-orientation="vertical"
            className="h-4 w-px bg-border"
          />

          <button
            type="button"
            onClick={() => onAction("more_examples")}
            className="inline-flex min-h-9 cursor-pointer items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold text-ink transition-colors hover:bg-primary-soft hover:text-primary [@media(pointer:coarse)]:min-h-11"
          >
            <Layers className="size-3.5 text-primary" aria-hidden="true" />
            More Examples
          </button>

          <span
            role="separator"
            aria-orientation="vertical"
            className="h-4 w-px bg-border"
          />

          <button
            type="button"
            onClick={() => onAction("practice_now")}
            className="inline-flex min-h-9 cursor-pointer items-center gap-1.5 rounded-full bg-primary px-3 py-1.5 text-xs font-semibold text-primary-foreground transition-colors hover:bg-primary-hover [@media(pointer:coarse)]:min-h-11"
          >
            <Dumbbell className="size-3.5" aria-hidden="true" />
            Practice Now
          </button>
        </motion.div>
      ) : null}
    </AnimatePresence>
  );
}

export interface HighlightResultSheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  action: HighlightActionType;
  selection: string;
  sentence: string;
  sourceType?: string;
  sourceUrl?: string;
  data: HighlightActionResponse | null;
  isLoading: boolean;
  error: string | null;
  onRunAction: (action: HighlightActionType, question?: string) => void;
}

const ACTION_TITLES: Record<HighlightActionType, string> = {
  ask_ai: "Ask AI Coach",
  more_examples: "Natural Examples",
  practice_now: "1-Minute Micro-Drill",
};

export function HighlightResultSheet({
  open,
  onOpenChange,
  action,
  selection,
  sentence,
  sourceType,
  sourceUrl,
  data,
  isLoading,
  error,
  onRunAction,
}: HighlightResultSheetProps) {
  const { isDemoMode, refreshSession } = useStudioSession();
  const [question, setQuestion] = React.useState("");
  const drillKey = `${selection}::${action}::${data?.microDrill?.promptEn ?? ""}`;
  const [drillState, setDrillState] = React.useState<{
    key: string;
    answer: string;
    checked: boolean;
  }>({ key: drillKey, answer: "", checked: false });
  const [savingPhrase, setSavingPhrase] = React.useState(false);

  const userAnswer = drillState.key === drillKey ? drillState.answer : "";
  const drillChecked = drillState.key === drillKey ? drillState.checked : false;

  const questionInputId = React.useId();
  const drillInputId = React.useId();

  const handleOpenChange = (nextOpen: boolean) => {
    if (!nextOpen) {
      setQuestion("");
    }
    onOpenChange(nextOpen);
  };

  const handleAskSubmit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const trimmed = question.trim();
    onRunAction("ask_ai", trimmed || undefined);
  };

  const handleCheckDrill = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!userAnswer.trim()) return;
    setDrillState({ key: drillKey, answer: userAnswer, checked: true });
  };

  const handleSaveSelection = async () => {
    if (!selection.trim() || savingPhrase) return;
    setSavingPhrase(true);
    const isMeaning = data?.action === "ask_ai" && !data.fallback;

    try {
      const headers: Record<string, string> = {
        "Content-Type": "application/json",
      };
      if (isDemoMode) {
        headers.Authorization = "Bearer fs_demo_local_key_2026";
      }

      const response = await fetch("/api/vocab", {
        method: "POST",
        headers,
        body: JSON.stringify({
          term: selection.trim(),
          type: inferVocabType(selection),
          // Only a real answer about the phrase is a meaning; otherwise the server asks the AI for one.
          primaryMeaningAr: isMeaning ? data?.answerAr?.trim() || undefined : undefined,
          sourceType: sourceType ?? "interactive_reader",
          sourceUrl: sourceUrl?.trim() || undefined,
          contextSentence: (sentence || selection).trim(),
          examples: data?.fallback ? undefined : data?.examples,
        }),
      });

      const body = (await response.json().catch(() => null)) as
        | CaptureResponse
        | { error?: string }
        | null;

      if (!response.ok) {
        const msg =
          (body && "error" in body && body.error) ||
          "Could not save this selection.";
        toast.error(msg);
        return;
      }

      const captureRes = body as CaptureResponse;
      toast.success(captureRes.toastMessage || "Phrase saved to your Vault!");
      await refreshSession();
      if (typeof window !== "undefined") {
        window.dispatchEvent(new CustomEvent("fluency:vocab-updated"));
      }
    } catch {
      toast.error("Network error while saving phrase.");
    } finally {
      setSavingPhrase(false);
    }
  };

  const isExactDrillMatch =
    Boolean(data?.microDrill?.answerEn) &&
    normalizePracticeText(userAnswer) ===
      normalizePracticeText(data?.microDrill?.answerEn ?? "");

  return (
    <Drawer open={open} onOpenChange={handleOpenChange}>
      <DrawerContent>
        <DrawerHeader className="pb-3">
          <div className="flex items-center justify-between gap-2">
            <Badge variant="primary" className="gap-1">
              <Sparkles className="size-3" aria-hidden="true" />
              {ACTION_TITLES[action]}
            </Badge>
            <AudioButton text={selection} accent="US" label="Listen" size="sm" />
          </div>

          <DrawerTitle className="mt-1 text-lg sm:text-xl">
            <EnText>“{selection}”</EnText>
          </DrawerTitle>

          <DrawerDescription className="sr-only">
            Interactive AI coaching, usage examples, and micro-practice for the
            selected English text.
          </DrawerDescription>

          {/* Mode Switcher Pills */}
          <div className="mt-2 flex flex-wrap gap-1.5">
            {(["ask_ai", "more_examples", "practice_now"] as const).map(
              (mode) => (
                <button
                  key={mode}
                  type="button"
                  aria-pressed={action === mode}
                  onClick={() => onRunAction(mode)}
                  className={cn(
                    "min-h-9 cursor-pointer rounded-full border px-3 py-1 text-xs font-medium transition-colors",
                    action === mode
                      ? "border-primary bg-primary-soft text-primary"
                      : "border-border bg-surface-muted text-ink-muted hover:text-ink",
                  )}
                >
                  {ACTION_TITLES[mode]}
                </button>
              ),
            )}
          </div>
        </DrawerHeader>

        {action === "ask_ai" ? (
          <form onSubmit={handleAskSubmit} className="mb-4 flex gap-2">
            <label htmlFor={questionInputId} className="visually-hidden">
              Optional question about this phrase
            </label>
            <Input
              id={questionInputId}
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
              placeholder="Ask anything (e.g. Is this formal for a senior standup?)"
              className="flex-1"
            />
            <Button
              type="submit"
              disabled={isLoading}
              aria-label="Send question"
            >
              <Send className="size-4" aria-hidden="true" />
              <span className="hidden sm:inline">Ask</span>
            </Button>
          </form>
        ) : null}

        {isLoading ? (
          <div className="flex flex-col gap-3 py-3" aria-busy="true">
            <div className="h-24 w-full rounded-2xl bg-surface-muted motion-safe:animate-pulse" />
            <div className="h-16 w-full rounded-2xl bg-surface-muted motion-safe:animate-pulse" />
          </div>
        ) : error ? (
          <div className="my-2 flex flex-col items-start gap-3 rounded-2xl border border-danger/30 bg-danger-soft p-4">
            <p className="text-sm font-medium text-danger">{error}</p>
            <Button
              variant="outline"
              size="sm"
              onClick={() => onRunAction(action, question.trim() || undefined)}
            >
              <RefreshCw className="size-3.5" aria-hidden="true" />
              Retry
            </Button>
          </div>
        ) : data ? (
          <div className="flex flex-col gap-4 pb-2">
            {data.answerAr ? (
              <div className="rounded-2xl border border-primary/20 bg-primary-soft/50 p-4">
                <ArText as="p" className="text-base font-medium text-ink">
                  {data.answerAr}
                </ArText>
              </div>
            ) : null}

            {/* More Examples List */}
            {data.examples && data.examples.length > 0 ? (
              <ul className="flex flex-col gap-2.5">
                {data.examples.map((ex, index) => (
                  <li
                    key={`${ex.sentenceEn}-${index}`}
                    className="rounded-2xl border border-border bg-surface-elevated p-3.5"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0 flex-1">
                        {ex.contextTag ? (
                          <Badge variant="outline" className="mb-1.5 text-[10px]">
                            {ex.contextTag}
                          </Badge>
                        ) : null}
                        <EnText
                          as="p"
                          className="text-sm font-medium text-ink leading-relaxed"
                        >
                          {ex.sentenceEn}
                        </EnText>
                        <ArText
                          as="p"
                          className="mt-1.5 text-sm text-ink-muted"
                        >
                          {ex.meaningAr}
                        </ArText>
                      </div>
                      <AudioButton
                        text={ex.sentenceEn}
                        size="sm"
                        variant="ghost"
                        label=""
                      />
                    </div>
                  </li>
                ))}
              </ul>
            ) : null}

            {/* Practice Now 1-Minute Micro-Drill */}
            {action === "practice_now" && data.microDrill ? (
              <div className="rounded-2xl border border-border bg-surface-elevated p-4">
                <div className="flex items-center justify-between gap-2">
                  <Badge variant="accent">
                    {data.microDrill.type === "fill_blank"
                      ? "Fill in the blank"
                      : "Natural Rewrite"}
                  </Badge>
                </div>

                <EnText
                  as="p"
                  className="mt-3 text-base font-semibold text-ink leading-relaxed"
                >
                  {data.microDrill.promptEn}
                </EnText>

                {data.microDrill.hintAr ? (
                  <ArText
                    as="p"
                    className="mt-1.5 text-xs text-ink-muted"
                  >
                    تلميح: {data.microDrill.hintAr}
                  </ArText>
                ) : null}

                <form
                  onSubmit={handleCheckDrill}
                  className="mt-4 flex flex-col gap-2.5"
                >
                  <label
                    htmlFor={drillInputId}
                    className="text-xs font-medium text-ink-muted"
                  >
                    Type your answer in English
                  </label>
                  <Input
                    id={drillInputId}
                    value={userAnswer}
                    onChange={(e) => {
                      setDrillState({
                        key: drillKey,
                        answer: e.target.value,
                        checked: false,
                      });
                    }}
                    placeholder="Type your natural phrasing…"
                    enterKeyHint="done"
                  />
                  <Button type="submit" disabled={!userAnswer.trim()}>
                    Check Answer
                  </Button>
                </form>

                {drillChecked ? (
                  <div
                    role="status"
                    className={cn(
                      "mt-4 rounded-xl border p-3.5",
                      isExactDrillMatch
                        ? "border-success/30 bg-success-soft"
                        : "border-accent/35 bg-accent-soft",
                    )}
                  >
                    <div className="flex items-center gap-2 text-sm font-semibold">
                      <CheckCircle2
                        className={cn(
                          "size-4 shrink-0",
                          isExactDrillMatch ? "text-success" : "text-accent-ink",
                        )}
                        aria-hidden="true"
                      />
                      <span
                        className={
                          isExactDrillMatch ? "text-success" : "text-accent-ink"
                        }
                      >
                        {isExactDrillMatch
                          ? "Spot on! Clean, natural phrasing."
                          : "Target native phrasing:"}
                      </span>
                    </div>

                    <div className="mt-2 flex items-center justify-between gap-2 rounded-lg bg-surface/80 px-3 py-2">
                      <EnText as="p" className="text-sm font-medium text-ink">
                        {data.microDrill.answerEn}
                      </EnText>
                      <AudioButton
                        text={data.microDrill.answerEn}
                        size="sm"
                        variant="ghost"
                        label=""
                      />
                    </div>

                    {data.microDrill.explanationAr ? (
                      <ArText
                        as="p"
                        className="mt-2.5 text-sm text-ink leading-relaxed"
                      >
                        {data.microDrill.explanationAr}
                      </ArText>
                    ) : null}
                  </div>
                ) : null}
              </div>
            ) : null}
          </div>
        ) : null}

        <DrawerFooter className="px-0">
          <Button
            variant="outline"
            onClick={handleSaveSelection}
            disabled={savingPhrase}
            className="w-full justify-center"
          >
            {savingPhrase ? (
              <>
                <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                Saving Phrase…
              </>
            ) : (
              <>
                <BookmarkPlus className="size-4" aria-hidden="true" />
                Save Highlighted Phrase to Vault
              </>
            )}
          </Button>
        </DrawerFooter>
      </DrawerContent>
    </Drawer>
  );
}
