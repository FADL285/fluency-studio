"use client";

import * as React from "react";
import { keepPreviousData, useQueryClient } from "@tanstack/react-query";
import { ChevronDown, Pencil, RefreshCw, Search, Tag } from "lucide-react";
import { AudioButton } from "@/components/interactive-text/audio-button";
import { InteractiveText } from "@/components/interactive-text/interactive-text";
import { ArText, EnText } from "@/components/layout/bidi-text";
import { PendingExplanation } from "@/components/layout/pending-explanation";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Disclosure } from "@/components/ui/disclosure";
import { Input } from "@/components/ui/input";
import { fetchJson } from "@/lib/query/fetch-json";
import { queryKeys } from "@/lib/query/keys";
import { useStudyQuery } from "@/lib/query/use-study-query";
import type { VocabExample, VocabItemDto } from "@/lib/types/domain";
import { cn } from "@/lib/utils";
import { EditWordSheet } from "./edit-word-sheet";

const CEFR_FILTERS = ["All", "A1", "A2", "B1", "B2", "C1", "C2"] as const;
const SOURCE_FILTERS = [
  { value: "All", label: "All" },
  { value: "course", label: "My course" },
  { value: "manual", label: "Typed in" },
  { value: "capture", label: "Quick add" },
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
        { signal, fallbackMessage: "Could not load your words." },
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
      ? "Could not load your words right now."
      : null;
  const loadVocab = () => vocabQuery.refetch();

  const activeFilters = [
    cefr === "All" ? null : cefr,
    SOURCE_FILTERS.find((option) => option.value === source && option.value !== "All")?.label,
  ]
    .filter(Boolean)
    .join(", ");

  const handleSaved = (saved: VocabItemDto) => {
    // Show the correction even if the refresh below fails.
    queryClient.setQueriesData<VocabItemDto[]>({ queryKey: ["vocab"] }, (list) =>
      list?.map((item) => (item.id === saved.id ? saved : item)),
    );
    window.dispatchEvent(new CustomEvent("fluency:vocab-updated", { detail: { corrected: saved } }));
  };

  return (
    <div className="flex flex-col gap-5">
      <div>
        <div className="relative">
          <Search
            className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-ink-muted"
            aria-hidden="true"
          />
          <Input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search in English or Arabic"
            aria-label="Search your words"
            className="pl-10"
          />
        </div>
        <Disclosure title={activeFilters ? `Filter: ${activeFilters}` : "Filter"}>
          <div className="space-y-3 pb-2">
            <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Level">
              {CEFR_FILTERS.map((level) => {
                const active = cefr === level;
                return (
                  <button
                    key={level}
                    type="button"
                    aria-pressed={active}
                    onClick={() => setCefr(level)}
                    className={cn(
                      "min-h-11 min-w-11 cursor-pointer rounded-full border px-3 py-1 text-xs font-medium transition-colors",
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

            <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Where you saved it">
              {SOURCE_FILTERS.map((opt) => {
                const active = source === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    aria-pressed={active}
                    onClick={() => setSource(opt.value)}
                    className={cn(
                      "min-h-11 min-w-11 cursor-pointer rounded-full border px-3 py-1 text-xs font-medium transition-colors",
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
        </Disclosure>
      </div>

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
        <div role="status" aria-label="Loading your words" className="divide-y divide-border rounded-2xl border border-border bg-surface">
          {[1, 2, 3, 4, 5, 6].map((skeleton) => (
            <div key={skeleton} className="space-y-2 px-4 py-3">
              <div className="h-5 w-36 rounded bg-surface-muted motion-safe:animate-pulse" />
              <div className="h-4 w-3/5 rounded bg-surface-muted motion-safe:animate-pulse" />
            </div>
          ))}
        </div>
      ) : items.length === 0 ? (
        <Card className="p-8 text-center">
          <ArText as="p" className="text-base text-ink-muted text-center">
            مفيش كلمات مطابقة للبحث ده دلوقتي. جرّب تغيّر الفلتر أو ضيف كلمة جديدة من زرار +.
          </ArText>
        </Card>
      ) : (
        <ul className="divide-y divide-border overflow-hidden rounded-2xl border border-border bg-surface">
          {items.map((item) => (
            <WordRow key={item.id} item={item} onEdit={setEditing} />
          ))}
        </ul>
      )}

      <EditWordSheet
        item={editing}
        onClose={(closed) => setEditing((open) => (open?.id === closed.id ? null : open))}
        onSaved={handleSaved}
      />
    </div>
  );
}

/** A saved word on one line. Tapping it shows the examples, the sound and the edit button. */
function WordRow({ item, onEdit }: { item: VocabItemDto; onEdit: (item: VocabItemDto) => void }) {
  const [open, setOpen] = React.useState(false);
  const detailsId = React.useId();
  return (
    <li>
      <div className="flex items-center gap-1 pr-2">
      <h3 className="min-w-0 flex-1">
        <button
          type="button"
          aria-expanded={open}
          aria-controls={detailsId}
          onClick={() => setOpen((current) => !current)}
          className="flex min-h-16 w-full cursor-pointer items-center gap-3 px-4 py-3 text-left transition-colors hover:bg-surface-muted/60"
        >
          <span className="min-w-0 flex-1">
            <EnText className="block wrap-anywhere text-base font-semibold leading-snug text-ink">{item.term}</EnText>
            {item.primaryMeaningAr ? (
              <ArText className={cn("mt-0.5 text-left text-sm text-ink-muted", open ? "block" : "line-clamp-1")}>
                {item.primaryMeaningAr}
              </ArText>
            ) : null}
          </span>
          {item.cefrLevel ? <Badge variant="outline">{item.cefrLevel}</Badge> : null}
          <ChevronDown
            className={cn("size-4 shrink-0 text-ink-muted transition-transform motion-reduce:transition-none", open && "rotate-180")}
            aria-hidden="true"
          />
        </button>
      </h3>
      <AudioButton text={item.term} accent="US" label="" size="sm" variant="ghost" />
      </div>
      <div id={detailsId} hidden={!open} className="space-y-3 px-4 pb-4">
        {open ? <WordDetails item={item} onEdit={onEdit} /> : null}
      </div>
    </li>
  );
}

function WordDetails({ item, onEdit }: { item: VocabItemDto; onEdit: (item: VocabItemDto) => void }) {
  return (
    <>
      <div className="flex flex-wrap items-center gap-2">
        <AudioButton text={item.term} accent="US" label="US" size="sm" />
        <AudioButton text={item.term} accent="UK" label="UK" size="sm" variant="outline" />
        {item.ipa ? <EnText className="font-mono text-xs text-ink-muted">{item.ipa}</EnText> : null}
        <Button
          variant="ghost"
          size="icon"
          className="ml-auto shrink-0 text-ink-muted"
          aria-label={`Edit ${item.term}`}
          onClick={() => onEdit(item)}
        >
          <Pencil className="size-4" aria-hidden="true" />
        </Button>
      </div>
      {item.primaryMeaningAr ? null : <PendingExplanation />}
      {/^https?:\/\//i.test(item.sourceUrl ?? "") ? (
        <a
          href={item.sourceUrl ?? undefined}
          target="_blank"
          rel="noreferrer"
          className="flex min-h-11 items-center text-sm text-primary underline-offset-2 hover:underline"
        >
          <span className="line-clamp-1 wrap-anywhere">{item.sourceUrl?.replace(/^https?:\/\/(www\.)?/i, "")}</span>
        </a>
      ) : null}
      {item.nuanceAr ? (
        <ArText as="p" className="text-sm text-ink">
          {item.nuanceAr}
        </ArText>
      ) : null}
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
    </>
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
