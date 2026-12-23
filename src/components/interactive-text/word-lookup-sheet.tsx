"use client";

import * as React from "react";
import { toast } from "sonner";
import {
  BookmarkCheck,
  BookmarkPlus,
  Flame,
  Loader2,
  RefreshCw,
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
import type { CaptureResponse, WordLookupResponse } from "@/lib/types/domain";
import { inferVocabType } from "@/lib/utils";

export interface WordLookupSheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  word: string;
  sentence: string;
  sourceType?: string;
  sourceUrl?: string;
  data: WordLookupResponse | null;
  isLoading: boolean;
  error: string | null;
  onRetry: () => void;
  /** Asks the AI about this sentence when the sheet shows the saved meaning. */
  onExplainInContext: () => void;
  onSaved?: (result: CaptureResponse) => void;
}

export function WordLookupSheet({
  open,
  onOpenChange,
  word,
  sentence,
  sourceType,
  sourceUrl,
  data,
  isLoading,
  error,
  onRetry,
  onExplainInContext,
  onSaved,
}: WordLookupSheetProps) {
  const { isDemoMode, refreshSession } = useStudioSession();
  const [saving, setSaving] = React.useState(false);
  const outcomeKey = `${word}::${sentence}::${data?.term ?? ""}`;
  const [savedEntry, setSavedEntry] = React.useState<{
    key: string;
    outcome: CaptureResponse;
  } | null>(null);

  const savedOutcome =
    savedEntry?.key === outcomeKey ? savedEntry.outcome : null;

  const handleSaveToVault = async () => {
    if (!data || saving) return;
    setSaving(true);

    try {
      const headers: Record<string, string> = {
        "Content-Type": "application/json",
      };
      if (isDemoMode) {
        headers.Authorization = "Bearer fs_demo_local_key_2026";
      }

      const payload = {
        term: data.term,
        type: inferVocabType(data.term),
        ipa: data.ipa || undefined,
        primaryMeaningAr: data.contextMeaningAr.trim() || undefined,
        // Without a meaning the server asks the AI again: empty lists would override its answer.
        allMeanings: data.contextMeaningAr ? data.allMeanings : undefined,
        nuanceAr: data.contextExplanationAr.trim() || undefined,
        cefrLevel: data.cefrLevel,
        sourceType: sourceType ?? "interactive_reader",
        sourceUrl: sourceUrl?.trim() || undefined,
        contextSentence: sentence.trim() || undefined,
        examples: data.contextMeaningAr
          ? data.allMeanings
              .filter((m) => Boolean(m.exampleEn))
              .map((m) => ({
                sentenceEn: m.exampleEn,
                meaningAr: m.exampleAr ?? m.meaningAr,
              }))
          : undefined,
      };

      const response = await fetch("/api/vocab", {
        method: "POST",
        headers,
        body: JSON.stringify(payload),
      });

      const body = (await response.json().catch(() => null)) as
        | CaptureResponse
        | { error?: string; message?: string }
        | null;

      if (!response.ok) {
        const message =
          (body && "error" in body && body.error) ||
          (body && "message" in body && body.message) ||
          "Could not save this word to your flashcards.";
        toast.error(message);
        return;
      }

      const result = body as CaptureResponse;
      setSavedEntry({ key: outcomeKey, outcome: result });

      const fallbackMessage =
        result.status === "deduplicated"
          ? "Already in your vault — added this new context & boosted its review priority."
          : "Saved to your FSRS deck!";

      toast.success(result.toastMessage || fallbackMessage);
      onSaved?.(result);
      await refreshSession();
      if (typeof window !== "undefined") {
        window.dispatchEvent(new CustomEvent("fluency:vocab-updated"));
      }
    } catch {
      toast.error("Network error while saving to your flashcards.");
    } finally {
      setSaving(false);
    }
  };

  const effectiveAlreadySaved = Boolean(
    data?.alreadySaved || savedOutcome?.item,
  );
  const isSavedMeaning = data?.source === "vault";
  const struggleCount =
    savedOutcome?.item?.lookupStruggleCount ?? data?.lookupStruggleCount ?? 0;

  return (
    <Drawer open={open} onOpenChange={onOpenChange}>
      <DrawerContent>
        <DrawerHeader className="pb-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <DrawerTitle className="text-2xl font-bold tracking-tight">
                {data?.term ?? word}
              </DrawerTitle>
              {data?.ipa ? (
                <span className="font-mono text-sm text-ink-muted">
                  {data.ipa}
                </span>
              ) : null}
              {data?.cefrLevel ? (
                <Badge variant="primary">{data.cefrLevel}</Badge>
              ) : null}
              {struggleCount > 0 ? (
                <Badge variant="accent" className="gap-1">
                  <Flame className="size-3" aria-hidden="true" />
                  Struggle ×{struggleCount}
                </Badge>
              ) : null}
            </div>

            {data ? (
              <div className="flex items-center gap-1.5">
                <AudioButton text={data.term} accent="US" label="US" />
                <AudioButton
                  text={data.term}
                  accent="UK"
                  label="UK"
                  variant="outline"
                />
              </div>
            ) : null}
          </div>

          <DrawerDescription className="sr-only">
            Context-aware Egyptian Arabic meaning, pronunciation audio, and
            flashcard saving for {data?.term ?? word}.
          </DrawerDescription>
        </DrawerHeader>

        {isLoading ? (
          <div className="flex flex-col gap-4 py-2" aria-busy="true">
            <div className="rounded-2xl border border-border bg-surface-muted/70 p-4">
              <div className="h-3 w-32 rounded bg-border motion-safe:animate-pulse" />
              <div className="mt-3 h-6 w-2/3 rounded bg-border motion-safe:animate-pulse" />
              <div className="mt-2 h-4 w-full rounded bg-border/80 motion-safe:animate-pulse" />
            </div>
            <div className="space-y-2.5">
              <div className="h-4 w-40 rounded bg-border motion-safe:animate-pulse" />
              <div className="h-16 w-full rounded-xl bg-surface-muted motion-safe:animate-pulse" />
              <div className="h-16 w-full rounded-xl bg-surface-muted motion-safe:animate-pulse" />
            </div>
          </div>
        ) : error ? (
          <div className="my-2 flex flex-col items-start gap-3 rounded-2xl border border-danger/30 bg-danger-soft p-4">
            <p className="text-sm font-medium text-danger">{error}</p>
            <Button variant="outline" size="sm" onClick={onRetry}>
              <RefreshCw className="size-3.5" aria-hidden="true" />
              Try again
            </Button>
          </div>
        ) : data ? (
          <div className="flex flex-col gap-5 pb-2">
            {/* Context-Aware Primary Meaning */}
            <section className="rounded-2xl border border-primary/25 bg-primary-soft/60 p-4">
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-primary">
                  {isSavedMeaning ? (
                    <BookmarkCheck className="size-3.5" aria-hidden="true" />
                  ) : (
                    <Sparkles className="size-3.5" aria-hidden="true" />
                  )}
                  {isSavedMeaning
                    ? "Your saved meaning"
                    : data.contextMeaningAr
                      ? "Meaning in this sentence"
                      : "No explanation yet"}
                </span>
                {data.cached && !data.unavailableAr ? (
                  <Badge variant="outline" className="text-[10px]">
                    Instant cache
                  </Badge>
                ) : null}
              </div>

              {data.contextMeaningAr ? (
                <ArText
                  as="p"
                  className="mt-2.5 text-xl font-bold text-ink sm:text-2xl"
                >
                  {data.contextMeaningAr}
                </ArText>
              ) : null}

              {data.unavailableAr ? (
                <div role="status" className="mt-2.5 flex flex-col gap-3">
                  <ArText as="p" className="text-sm text-ink">
                    {data.unavailableAr}
                  </ArText>
                  <Button
                    variant="outline"
                    onClick={onRetry}
                    className="min-h-11 w-full justify-center"
                  >
                    <RefreshCw className="size-4" aria-hidden="true" />
                    Try again
                  </Button>
                </div>
              ) : null}

              {data.contextExplanationAr ? (
                <ArText
                  as="p"
                  className="mt-2 text-sm text-ink-muted leading-relaxed"
                >
                  {data.contextExplanationAr}
                </ArText>
              ) : null}

              {sentence ? (
                <div className="mt-3 rounded-xl border border-border bg-surface/80 px-3 py-2">
                  <EnText as="p" className="text-xs text-ink-muted leading-relaxed">
                    “{sentence}”
                  </EnText>
                </div>
              ) : null}

              {isSavedMeaning && !data.unavailableAr ? (
                <Button
                  variant="outline"
                  onClick={onExplainInContext}
                  className="mt-3 min-h-11 w-full justify-center"
                >
                  <Sparkles className="size-4" aria-hidden="true" />
                  Explain in this sentence
                </Button>
              ) : null}
            </section>

            {/* Common Collocations */}
            {data.collocations && data.collocations.length > 0 ? (
              <section className="flex flex-col gap-2">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-ink-muted">
                  Natural Collocations
                </h3>
                <div className="flex flex-wrap gap-1.5">
                  {data.collocations.map((collocation) => (
                    <Badge key={collocation} variant="default" className="py-1">
                      <EnText>{collocation}</EnText>
                    </Badge>
                  ))}
                </div>
              </section>
            ) : null}

            {/* All Common Meanings */}
            {data.allMeanings && data.allMeanings.length > 0 ? (
              <section className="flex flex-col gap-2.5">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-ink-muted">
                  All Common Meanings
                </h3>
                <ul className="flex flex-col gap-2.5">
                  {data.allMeanings.map((meaning, index) => (
                    <li
                      key={`${meaning.partOfSpeech}-${index}`}
                      className="rounded-2xl border border-border bg-surface-elevated p-3.5"
                    >
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <Badge variant="outline" className="text-[11px]">
                          {meaning.partOfSpeech}
                        </Badge>
                        <ArText
                          as="span"
                          className="text-base font-semibold text-ink"
                        >
                          {meaning.meaningAr}
                        </ArText>
                      </div>

                      {meaning.nuanceAr ? (
                        <ArText
                          as="p"
                          className="mt-1 text-xs text-ink-muted"
                        >
                          {meaning.nuanceAr}
                        </ArText>
                      ) : null}

                      {meaning.exampleEn ? (
                        <div className="mt-2.5 flex items-start justify-between gap-2 rounded-xl bg-surface-muted/80 px-3 py-2">
                          <div className="min-w-0 flex-1">
                            <EnText
                              as="p"
                              className="text-sm text-ink leading-snug"
                            >
                              {meaning.exampleEn}
                            </EnText>
                            {meaning.exampleAr ? (
                              <ArText
                                as="p"
                                className="mt-1 text-xs text-ink-muted"
                              >
                                {meaning.exampleAr}
                              </ArText>
                            ) : null}
                          </div>
                          <AudioButton
                            text={meaning.exampleEn}
                            size="sm"
                            variant="ghost"
                            label=""
                          />
                        </div>
                      ) : null}
                    </li>
                  ))}
                </ul>
              </section>
            ) : null}
          </div>
        ) : null}

        {data ? (
          <DrawerFooter className="px-0">
            <Button
              size="lg"
              variant={effectiveAlreadySaved ? "secondary" : "primary"}
              onClick={handleSaveToVault}
              disabled={saving}
              className="w-full justify-center"
            >
              {saving ? (
                <>
                  <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                  Updating Vault…
                </>
              ) : effectiveAlreadySaved ? (
                <>
                  <BookmarkCheck
                    className="size-4 text-primary"
                    aria-hidden="true"
                  />
                  {savedOutcome
                    ? "Saved — Log Another Context"
                    : "In Vault · Log Context & Boost Priority"}
                </>
              ) : (
                <>
                  <BookmarkPlus className="size-4" aria-hidden="true" />
                  Save to Flashcards
                </>
              )}
            </Button>
          </DrawerFooter>
        ) : null}
      </DrawerContent>
    </Drawer>
  );
}
