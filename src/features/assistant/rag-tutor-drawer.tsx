"use client";

import * as React from "react";
import { toast } from "sonner";
import {
  BookmarkCheck,
  BookmarkPlus,
  Bot,
  Loader2,
  RotateCcw,
  Send,
  Sparkles,
} from "lucide-react";
import { AudioButton } from "@/components/interactive-text/audio-button";
import { InteractiveText } from "@/components/interactive-text/interactive-text";
import { ArText, EnText } from "@/components/layout/bidi-text";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Drawer,
  DrawerContent,
  DrawerDescription,
  DrawerHeader,
  DrawerTitle,
} from "@/components/ui/drawer";
import { Input } from "@/components/ui/input";
import type { AssistantSnapshotSummary } from "@/lib/ielts/types";
import type { AssistantMessageDto } from "@/lib/ielts/types";
import type { CaptureResponse } from "@/lib/types/domain";
import { cn } from "@/lib/utils";

const STARTER_PROMPTS = [
  "Why do I keep mixing up tenses?",
  "Quiz me on words I struggled with",
  "How do I raise IELTS Writing to 8.0?",
] as const;

export interface RagTutorDrawerProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onVocabSaved?: () => void;
}

export function RagTutorDrawer({
  open,
  onOpenChange,
  onVocabSaved,
}: RagTutorDrawerProps) {
  const [threadId, setThreadId] = React.useState<string>("");
  const [messages, setMessages] = React.useState<AssistantMessageDto[]>([]);
  const [snapshot, setSnapshot] =
    React.useState<AssistantSnapshotSummary | null>(null);
  const [hasLoadedThread, setHasLoadedThread] = React.useState(false);
  const [sending, setSending] = React.useState(false);
  const [clearing, setClearing] = React.useState(false);
  const [inputValue, setInputValue] = React.useState("");
  const [savedTerms, setSavedTerms] = React.useState<
    Record<string, "saving" | "saved" | "deduplicated">
  >({});

  const scrollEndRef = React.useRef<HTMLDivElement>(null);
  const tempSeqRef = React.useRef(0);

  React.useEffect(() => {
    if (!open) return;
    const controller = new AbortController();

    void fetch("/api/assistant", { signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) return null;
        return (await response.json()) as {
          threadId: string;
          messages: AssistantMessageDto[];
          snapshotSummary: AssistantSnapshotSummary;
        };
      })
      .then((data) => {
        if (!data || controller.signal.aborted) return;
        setThreadId(data.threadId);
        setMessages(data.messages ?? []);
        setSnapshot(data.snapshotSummary ?? null);
        setHasLoadedThread(true);
      })
      .catch((err) => {
        if (err instanceof DOMException && err.name === "AbortError") return;
        toast.error("Could not load AI Tutor history right now.");
        setHasLoadedThread(true);
      });

    return () => {
      controller.abort();
    };
  }, [open]);

  React.useEffect(() => {
    if (open && messages.length > 0) {
      scrollEndRef.current?.scrollIntoView({ behavior: "smooth" });
    }
  }, [open, messages.length]);

  const sendMessage = async (textToSend: string) => {
    const trimmed = textToSend.trim();
    if (!trimmed || sending) return;

    tempSeqRef.current += 1;
    const optimisticUser: AssistantMessageDto = {
      id: `temp-${tempSeqRef.current}`,
      role: "user",
      content: trimmed,
      createdAt: "",
    };

    setMessages((prev) => [...prev, optimisticUser]);
    setInputValue("");
    setSending(true);

    try {
      const response = await fetch("/api/assistant", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "send",
          message: trimmed,
          threadId: threadId || undefined,
        }),
      });

      const body = (await response.json().catch(() => null)) as
        | {
            threadId: string;
            userMessage: AssistantMessageDto;
            assistantMessage: AssistantMessageDto;
            snapshotSummary: AssistantSnapshotSummary;
            error?: string;
          }
        | null;

      if (!response.ok || !body?.assistantMessage) {
        setMessages((prev) =>
          prev.filter((msg) => msg.id !== optimisticUser.id),
        );
        toast.error(body?.error || "AI Tutor could not answer right now.");
        return;
      }

      setThreadId(body.threadId);
      setSnapshot(body.snapshotSummary);
      setMessages((prev) => [
        ...prev.filter((msg) => msg.id !== optimisticUser.id),
        body.userMessage,
        body.assistantMessage,
      ]);
    } catch {
      setMessages((prev) => prev.filter((msg) => msg.id !== optimisticUser.id));
      toast.error("Network error while reaching AI Tutor.");
    } finally {
      setSending(false);
    }
  };

  const handleClear = async () => {
    if (clearing || sending) return;
    setClearing(true);
    try {
      const response = await fetch("/api/assistant", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "clear" }),
      });
      if (!response.ok) {
        toast.error("Could not reset chat.");
        return;
      }
      const data = (await response.json()) as {
        threadId: string;
        messages: AssistantMessageDto[];
        snapshotSummary: AssistantSnapshotSummary;
      };
      setThreadId(data.threadId);
      setMessages(data.messages);
      setSnapshot(data.snapshotSummary);
      toast.success("Started a fresh coaching thread.");
    } finally {
      setClearing(false);
    }
  };

  const handleSaveSuggestedVocab = async (vocab: {
    term: string;
    meaningAr: string;
    exampleEn: string;
  }) => {
    const key = vocab.term.toLowerCase();
    if (savedTerms[key] === "saving") return;
    setSavedTerms((prev) => ({ ...prev, [key]: "saving" }));

    try {
      const response = await fetch("/api/vocab", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          term: vocab.term,
          primaryMeaningAr: vocab.meaningAr,
          contextSentence: vocab.exampleEn,
          sourceType: "ai_tutor",
        }),
      });

      const body = (await response.json().catch(() => null)) as
        | CaptureResponse
        | { error?: string }
        | null;

      if (!response.ok || !body || !("status" in body)) {
        setSavedTerms((prev) => {
          const next = { ...prev };
          delete next[key];
          return next;
        });
        toast.error(
          (body && "error" in body && body.error) ||
            "Could not save word to flashcards.",
        );
        return;
      }

      setSavedTerms((prev) => ({
        ...prev,
        [key]: body.status === "deduplicated" ? "deduplicated" : "saved",
      }));
      toast.success(body.toastMessage);
      if (typeof window !== "undefined") {
        window.dispatchEvent(new CustomEvent("fluency:vocab-updated"));
      }
      onVocabSaved?.();
    } catch {
      setSavedTerms((prev) => {
        const next = { ...prev };
        delete next[key];
        return next;
      });
      toast.error("Network error while saving flashcard.");
    }
  };

  return (
    <Drawer open={open} onOpenChange={onOpenChange}>
      <DrawerContent className="max-w-3xl h-[86dvh]">
        <DrawerHeader className="border-b border-border/80 pb-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-primary">
              <Bot className="size-4" aria-hidden="true" />
              Personal RAG AI Tutor
            </div>

            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={handleClear}
              disabled={clearing || sending}
              className="gap-1.5 text-xs text-ink-muted"
            >
              <RotateCcw className="size-3.5" aria-hidden="true" />
              Reset chat
            </Button>
          </div>

          <DrawerTitle className="flex items-center gap-2">
            Cairo Coaching Desk
          </DrawerTitle>
          <DrawerDescription>
            Grounded in your live FSRS cards, speaking corrections, weak
            sounds, EF SET &amp; IELTS progress.
          </DrawerDescription>

          {snapshot ? (
            <div className="mt-1.5 flex flex-wrap gap-1.5">
              <Badge variant="mono" className="text-[11px]">
                {snapshot.overallCefr ? `${snapshot.overallCefr} · ` : null}Band{" "}
                {snapshot.estimatedIeltsBand.toFixed(1)} →{" "}
                {snapshot.targetIeltsBand.toFixed(1)}
              </Badge>
              <Badge variant="outline" className="text-[11px]">
                {snapshot.dueCardsCount} due FSRS
              </Badge>
              <Badge variant="outline" className="text-[11px]">
                {snapshot.struggleVocabCount} struggle words
              </Badge>
              {snapshot.benchmarkDue ? (
                <Badge variant="accent" className="text-[11px]">
                  EF SET Due
                </Badge>
              ) : null}
            </div>
          ) : null}
        </DrawerHeader>

        {/* Scrollable Chat History */}
        <div className="flex flex-1 flex-col gap-4 py-4">
          {!hasLoadedThread && messages.length === 0 ? (
            <div className="flex items-center justify-center gap-2 py-12 text-sm text-ink-muted">
              <Loader2 className="size-4 animate-spin" aria-hidden="true" />
              Loading your personal study context…
            </div>
          ) : (
            messages.map((msg) => {
              const isUser = msg.role === "user";
              return (
                <div
                  key={msg.id}
                  className={cn(
                    "flex flex-col gap-2",
                    isUser ? "items-end" : "items-start",
                  )}
                >
                  <div
                    className={cn(
                      "max-w-[94%] rounded-2xl border px-4 py-3 sm:max-w-[88%]",
                      isUser
                        ? "border-primary/25 bg-primary text-primary-foreground"
                        : "border-border bg-surface-muted/55 text-ink",
                    )}
                  >
                    {isUser ? (
                      <p className="text-sm leading-relaxed">{msg.content}</p>
                    ) : (
                      <ArText
                        as="div"
                        className="whitespace-pre-line text-sm leading-relaxed text-ink"
                      >
                        {msg.content}
                      </ArText>
                    )}

                    {/* Retrieved Citations */}
                    {!isUser && msg.citations && msg.citations.length > 0 ? (
                      <div className="mt-3 flex flex-wrap gap-1.5 border-t border-border/70 pt-2.5">
                        {msg.citations.map((citation, idx) => (
                          <span
                            key={`${msg.id}-cit-${idx}`}
                            className="inline-flex items-center gap-1 rounded-full border border-border bg-surface px-2.5 py-0.5 font-mono text-[11px] text-ink-muted"
                          >
                            <Sparkles
                              className="size-2.5 text-primary"
                              aria-hidden="true"
                            />
                            {citation}
                          </span>
                        ))}
                      </div>
                    ) : null}
                  </div>

                  {/* 1-Tap Save Suggested Vocab Cards */}
                  {!isUser &&
                  msg.suggestedVocab &&
                  msg.suggestedVocab.length > 0 ? (
                    <div className="grid w-full max-w-[94%] gap-2 sm:max-w-[88%] sm:grid-cols-2">
                      {msg.suggestedVocab.map((vocab) => {
                        const key = vocab.term.toLowerCase();
                        const saveState = savedTerms[key];
                        return (
                          <div
                            key={`${msg.id}-vocab-${vocab.term}`}
                            className="flex flex-col justify-between gap-2 rounded-xl border border-border bg-surface p-3 shadow-2xs"
                          >
                            <div className="space-y-1">
                              <div className="flex items-center justify-between gap-2">
                                <EnText className="text-sm font-semibold text-ink">
                                  {vocab.term}
                                </EnText>
                                <AudioButton
                                  text={vocab.term}
                                  size="sm"
                                  variant="ghost"
                                  label=""
                                />
                              </div>
                              <ArText
                                as="p"
                                className="text-xs text-ink-muted"
                              >
                                {vocab.meaningAr}
                              </ArText>
                              <InteractiveText
                                text={vocab.exampleEn}
                                sourceType="ai_tutor"
                                className="text-xs leading-relaxed text-ink-muted"
                              />
                            </div>

                            <Button
                              type="button"
                              size="sm"
                              variant={saveState ? "secondary" : "soft"}
                              disabled={saveState === "saving"}
                              onClick={() => void handleSaveSuggestedVocab(vocab)}
                              className="mt-1 w-full gap-1.5"
                            >
                              {saveState === "saving" ? (
                                <>
                                  <Loader2
                                    className="size-3.5 animate-spin"
                                    aria-hidden="true"
                                  />
                                  Saving…
                                </>
                              ) : saveState === "deduplicated" ? (
                                <>
                                  <BookmarkCheck
                                    className="size-3.5 text-success"
                                    aria-hidden="true"
                                  />
                                  Boosted FSRS ✓
                                </>
                              ) : saveState === "saved" ? (
                                <>
                                  <BookmarkCheck
                                    className="size-3.5 text-success"
                                    aria-hidden="true"
                                  />
                                  Saved to Flashcards ✓
                                </>
                              ) : (
                                <>
                                  <BookmarkPlus
                                    className="size-3.5"
                                    aria-hidden="true"
                                  />
                                  Save to Flashcards
                                </>
                              )}
                            </Button>
                          </div>
                        );
                      })}
                    </div>
                  ) : null}
                </div>
              );
            })
          )}

          {sending ? (
            <div className="flex items-center gap-2 rounded-2xl border border-border bg-surface-muted/40 px-4 py-3 text-xs text-ink-muted">
              <Loader2 className="size-4 animate-spin text-primary" aria-hidden="true" />
              Searching your FSRS vault, error log &amp; IELTS metrics…
            </div>
          ) : null}

          <div ref={scrollEndRef} />
        </div>

        {/* Sticky Bottom Starter Chips & Input Composer */}
        <div className="sticky bottom-0 -mx-5 border-t border-border bg-surface/95 px-5 pt-3 pb-2 backdrop-blur-md sm:-mx-6 sm:px-6">
          <div className="mb-2.5 flex items-center gap-2 overflow-x-auto pb-1">
            {STARTER_PROMPTS.map((chip) => (
              <button
                key={chip}
                type="button"
                disabled={sending}
                onClick={() => void sendMessage(chip)}
                className="min-h-9 shrink-0 cursor-pointer rounded-full border border-border-strong bg-surface-muted/70 px-3 py-1.5 text-xs font-medium text-ink transition-colors hover:border-primary/40 hover:bg-primary-soft hover:text-primary disabled:opacity-50"
              >
                {chip}
              </button>
            ))}
          </div>

          <form
            onSubmit={(event) => {
              event.preventDefault();
              void sendMessage(inputValue);
            }}
            className="flex items-center gap-2"
          >
            <Input
              value={inputValue}
              onChange={(event) => setInputValue(event.target.value)}
              placeholder="Ask about tenses, failed words, IELTS Band 8, or pronunciation..."
              aria-label="Ask your personal AI tutor"
              disabled={sending}
              className="flex-1"
            />
            <Button
              type="submit"
              disabled={sending || !inputValue.trim()}
              aria-label="Send message to AI Tutor"
              className="shrink-0 gap-1.5"
            >
              {sending ? (
                <Loader2 className="size-4 animate-spin" aria-hidden="true" />
              ) : (
                <Send className="size-4" aria-hidden="true" />
              )}
              <span className="hidden sm:inline">Ask</span>
            </Button>
          </form>
        </div>
      </DrawerContent>
    </Drawer>
  );
}
