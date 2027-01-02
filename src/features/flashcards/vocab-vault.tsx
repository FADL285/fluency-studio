"use client";

import * as React from "react";
import { keepPreviousData, useQueryClient } from "@tanstack/react-query";
import { Flame, Pencil, RefreshCw, Search, Tag } from "lucide-react";
import { AudioButton } from "@/components/interactive-text/audio-button";
import { InteractiveText } from "@/components/interactive-text/interactive-text";
import { ArText, EnText } from "@/components/layout/bidi-text";
import { PendingExplanation } from "@/components/layout/pending-explanation";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { fetchJson } from "@/lib/query/fetch-json";
import { queryKeys } from "@/lib/query/keys";
import { useStudyQuery } from "@/lib/query/use-study-query";
import type { VocabExample, VocabItemDto } from "@/lib/types/domain";
import { cn } from "@/lib/utils";
import { EditWordSheet } from "./edit-word-sheet";

const CEFR_FILTERS = ["All", "A1", "A2", "B1", "B2", "C1", "C2"] as const;
const SOURCE_FILTERS = [
  { value: "All", label: "All Sources" },
  { value: "manual", label: "Manual" },
  { value: "capture", label: "Capture" },
  { value: "media", label: "Media" },
  { value: "speaking", label: "Speaking" },
] as const;

export function VocabVault() {
  const [query, setQuery] = React.useState("");
  const [cefr, setCefr] = React.useState<string>("All");
  const [source, setSource] = React.useState<string>("All");
  const [editing, setEditing] = React.useState<VocabItemDto | null>(null);
  const [debouncedQuery, setDebouncedQuery] = React.useState("");

  React.useEffect(() => {
    const timer = setTimeout(() => setDebouncedQuery(query.trim()), 160);
    return () => clearTimeout(timer);
  }, [query]);

  const filters = React.useMemo(() => {
    const next: Record<string, string> = {};
    if (debouncedQuery) next.q = debouncedQuery;
    if (cefr !== "All") next.cefr = cefr;
    if (source !== "All") next.source = source;
    return next;
  }, [cefr, debouncedQuery, source]);

  // Cached per filter set; saving or reviewing a word invalidates it app-wide.
  const queryClient = useQueryClient();
  const vocabQuery = useStudyQuery({
    queryKey: queryKeys.vocab(filters),
    queryFn: async ({ signal }) => {
      const data = await fetchJson<{ items?: VocabItemDto[] }>(
        `/api/vocab?${new URLSearchParams(filters).toString()}`,
        { signal, fallbackMessage: "Could not load vocabulary vault." },
      );
      return data.items ?? [];
    },
    placeholderData: keepPreviousData,
  });
  const items = vocabQuery.data ?? [];
  // Never show "nothing found" from the previous filter's results while the new one loads.
  const loading = vocabQuery.isPending || (vocabQuery.isPlaceholderData && items.length === 0);
  const error =
    vocabQuery.isError && items.length === 0
      ? "Could not load vocabulary items right now."
      : null;
  const loadVocab = () => vocabQuery.refetch();

  const handleSaved = (saved: VocabItemDto) => {
    // Show the correction even if the refresh below fails.
    queryClient.setQueriesData<VocabItemDto[]>({ queryKey: ["vocab"] }, (list) =>
      list?.map((item) => (item.id === saved.id ? saved : item)),
    );
    window.dispatchEvent(new CustomEvent("fluency:vocab-updated", { detail: { corrected: saved } }));
  };

  return (
    <div className="flex flex-col gap-5">
      {/* Search & Filter Bar */}
      <Card className="p-4">
        <div className="flex flex-col gap-4">
          <div className="relative">
            <Search
              className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-ink-muted"
              aria-hidden="true"
            />
            <Input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search English terms, Egyptian Arabic meanings, or tags..."
              aria-label="Search vocabulary vault"
              className="pl-10"
            />
          </div>

          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Filter by CEFR level">
              {CEFR_FILTERS.map((level) => {
                const active = cefr === level;
                return (
                  <button
                    key={level}
                    type="button"
                    aria-pressed={active}
                    onClick={() => setCefr(level)}
                    className={cn(
                      "min-h-9 cursor-pointer rounded-full border px-3 py-1 text-xs font-medium transition-colors",
                      active
                        ? "border-primary bg-primary-soft text-primary"
                        : "border-border bg-surface-muted text-ink-muted hover:border-border-strong hover:text-ink",
                    )}
                  >
                    {level}
                  </button>
                );
              })}
            </div>

            <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Filter by source">
              {SOURCE_FILTERS.map((opt) => {
                const active = source === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    aria-pressed={active}
                    onClick={() => setSource(opt.value)}
                    className={cn(
                      "min-h-9 cursor-pointer rounded-full border px-3 py-1 text-xs font-medium transition-colors",
                      active
                        ? "border-accent/40 bg-accent-soft text-accent-ink"
                        : "border-border bg-surface-muted text-ink-muted hover:border-border-strong hover:text-ink",
                    )}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </Card>

      {error ? (
        <Card className="border-danger/30 bg-danger-soft/50 p-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm font-medium text-danger">{error}</p>
            <Button variant="outline" size="sm" onClick={() => void loadVocab()}>
              <RefreshCw className="size-3.5" aria-hidden="true" />
              Retry
            </Button>
          </div>
        </Card>
      ) : null}

      {loading ? (
        <div className="grid gap-4 md:grid-cols-2">
          {[1, 2, 3, 4].map((skeleton) => (
            <Card key={skeleton} className="p-5">
              <div className="space-y-3">
                <div className="h-6 w-36 rounded bg-surface-muted motion-safe:animate-pulse" />
                <div className="h-5 w-4/5 rounded bg-surface-muted motion-safe:animate-pulse" />
                <div className="h-16 w-full rounded bg-surface-muted motion-safe:animate-pulse" />
              </div>
            </Card>
          ))}
        </div>
      ) : items.length === 0 ? (
        <Card className="p-8 text-center">
          <ArText as="p" className="text-base text-ink-muted text-center">
            مفيش كلمات مطابقة للبحث ده دلوقتي. جرّب تغيّر الفلتر أو أضف كلمة جديدة من Quick Capture!
          </ArText>
        </Card>
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {items.map((item) => (
            <Card key={item.id} className="flex flex-col justify-between">
              <CardHeader className="pb-3">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="space-y-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <CardTitle className="wrap-anywhere text-xl">
                        <EnText>{item.term}</EnText>
                      </CardTitle>
                      {item.cefrLevel ? (
                        <Badge variant="primary" className="font-mono">
                          {item.cefrLevel}
                        </Badge>
                      ) : null}
                      {item.lookupStruggleCount > 0 ? (
                        <Badge variant="accent" className="gap-1">
                          <Flame className="size-3" aria-hidden="true" />
                          {item.lookupStruggleCount}x struggle
                        </Badge>
                      ) : null}
                    </div>
                    <div className="flex flex-wrap items-center gap-2 text-xs text-ink-muted">
                      {item.ipa ? (
                        <>
                          <EnText className="font-mono">{item.ipa}</EnText>
                          <span>·</span>
                        </>
                      ) : null}
                      <span>{item.type.replace("_", " ")}</span>
                      <span>·</span>
                      <span className="font-mono">{item.sourceType}</span>
                    </div>
                    {/^https?:\/\//i.test(item.sourceUrl ?? "") ? (
                      <a
                        href={item.sourceUrl ?? undefined}
                        target="_blank"
                        rel="noreferrer"
                        className="flex min-h-11 items-center text-xs text-primary underline-offset-2 hover:underline"
                      >
                        <span className="line-clamp-1 wrap-anywhere">{item.sourceUrl?.replace(/^https?:\/\/(www\.)?/i, "")}</span>
                      </a>
                    ) : null}
                  </div>

                  <div className="flex items-center gap-1.5">
                    <AudioButton
                      text={item.term}
                      accent="US"
                      label="US"
                      size="sm"
                    />
                    <AudioButton
                      text={item.term}
                      accent="UK"
                      label="UK"
                      size="sm"
                      variant="outline"
                    />
                  </div>
                </div>
              </CardHeader>

              <CardContent className="space-y-4">
                <div className="rounded-xl border border-primary/20 bg-primary-soft/45 p-3.5">
                  <div className="flex flex-row-reverse items-start justify-between gap-2">
                    {item.primaryMeaningAr ? (
                      <ArText as="p" className="min-w-0 wrap-anywhere text-base font-bold text-ink">
                        {item.primaryMeaningAr}
                      </ArText>
                    ) : (
                      <PendingExplanation className="min-w-0" />
                    )}
                    <Button
                      variant="ghost"
                      size="icon"
                      className="-mt-2 -ml-2 shrink-0 text-ink-muted"
                      aria-label={`Edit ${item.term}`}
                      onClick={() => setEditing(item)}
                    >
                      <Pencil className="size-4" aria-hidden="true" />
                    </Button>
                  </div>
                  {item.nuanceAr ? (
                    <ArText as="p" className="mt-1 text-xs text-ink-muted">
                      {item.nuanceAr}
                    </ArText>
                  ) : null}
                </div>

                {item.examples.length > 0 ? (
                  <div className="space-y-2">
                    {item.examples.slice(0, 2).map((ex, idx) => (
                      <VaultExample key={`${item.id}-ex-${idx}`} example={ex} />
                    ))}
                    {item.examples.length > 2 ? (
                      /* Re-captures append new examples after the saved ones. */
                      <details className="group">
                        <summary className="cursor-pointer text-xs font-medium text-ink-muted hover:text-ink">
                          {item.examples.length - 2} more{" "}
                          {item.examples.length - 2 === 1 ? "example" : "examples"}
                        </summary>
                        <div className="mt-2 space-y-2">
                          {item.examples.slice(2).map((ex, idx) => (
                            <VaultExample key={`${item.id}-ex-${idx + 2}`} example={ex} />
                          ))}
                        </div>
                      </details>
                    ) : null}
                  </div>
                ) : item.sourceContexts[0] ? (
                  /* Imported words have the lesson's sentence instead of AI examples. */
                  <div className="flex items-start justify-between gap-2 rounded-xl border border-border bg-surface-muted/45 p-3">
                    <InteractiveText
                      text={item.sourceContexts[0].sentence}
                      sourceType="vocab_vault"
                      className="text-sm leading-relaxed"
                    />
                    <AudioButton
                      text={item.sourceContexts[0].sentence}
                      accent="US"
                      label=""
                      size="sm"
                      variant="ghost"
                    />
                  </div>
                ) : null}

                {item.tags.length > 0 ? (
                  <div className="flex flex-wrap items-center gap-1.5 pt-1">
                    <Tag className="size-3.5 text-ink-muted" aria-hidden="true" />
                    {item.tags.map((tag) => (
                      <Badge key={tag} variant="outline" className="text-[11px]">
                        {tag}
                      </Badge>
                    ))}
                  </div>
                ) : null}
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      <EditWordSheet
        item={editing}
        onClose={(closed) => setEditing((open) => (open?.id === closed.id ? null : open))}
        onSaved={handleSaved}
      />
    </div>
  );
}

function VaultExample({ example }: { example: VocabExample }) {
  return (
    <div className="rounded-xl border border-border bg-surface-muted/45 p-3">
      <div className="flex items-start justify-between gap-2">
        <InteractiveText
          text={example.sentenceEn}
          sourceType="vocab_vault"
          className="text-sm leading-relaxed"
        />
        <AudioButton text={example.sentenceEn} accent="US" label="" size="sm" variant="ghost" />
      </div>
      <ArText as="p" className="mt-1 text-xs text-ink-muted">
        {example.meaningAr}
      </ArText>
    </div>
  );
}
