"use client";

import * as React from "react";
import {
  AlertTriangle,
  CheckCircle2,
  PlayCircle,
  RefreshCw,
  RotateCcw,
  XCircle,
} from "lucide-react";
import { AudioButton } from "@/components/interactive-text/audio-button";
import { InteractiveText } from "@/components/interactive-text/interactive-text";
import { ArText, EnText } from "@/components/layout/bidi-text";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import type { GrammarMiniQuizItem, GrammarNoteDto } from "@/lib/types/domain";
import { cn } from "@/lib/utils";

const CEFR_FILTERS = ["All", "A1", "A2", "B1", "B2", "C1", "C2"] as const;

function GrammarMiniQuizBlock({ items }: { items: GrammarMiniQuizItem[] }) {
  const [answers, setAnswers] = React.useState<Record<string, number>>({});

  if (items.length === 0) return null;

  return (
    <div className="space-y-3 rounded-2xl border border-border bg-surface-muted/40 p-4">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-semibold uppercase tracking-wider text-primary">
          Interactive Mini-Quiz
        </span>
        {Object.keys(answers).length > 0 ? (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => setAnswers({})}
            className="gap-1 text-xs text-ink-muted"
          >
            <RotateCcw className="size-3" aria-hidden="true" />
            Reset
          </Button>
        ) : null}
      </div>

      <div className="space-y-4">
        {items.map((quiz, qIdx) => {
          const selectedIndex = answers[quiz.id];
          const answered = selectedIndex !== undefined;
          const isCorrect = selectedIndex === quiz.correctIndex;

          return (
            <div
              key={quiz.id}
              className="space-y-2.5 rounded-xl border border-border bg-surface p-3.5"
            >
              <EnText as="p" className="text-sm font-semibold text-ink">
                {qIdx + 1}. {quiz.question}
              </EnText>

              <div className="grid gap-2 sm:grid-cols-2">
                {quiz.options.map((option, optIdx) => {
                  const chosen = selectedIndex === optIdx;
                  const rightOption = optIdx === quiz.correctIndex;

                  return (
                    <button
                      key={`${quiz.id}-${optIdx}`}
                      type="button"
                      onClick={() =>
                        setAnswers((prev) => ({ ...prev, [quiz.id]: optIdx }))
                      }
                      aria-pressed={chosen}
                      className={cn(
                        "flex min-h-11 cursor-pointer items-center justify-between gap-2 rounded-xl border px-3 py-2 text-left text-xs font-medium transition-colors",
                        !answered &&
                          "border-border bg-surface-muted/60 text-ink hover:border-primary/40 hover:bg-primary-soft/40",
                        answered &&
                          rightOption &&
                          "border-success/50 bg-success-soft text-success",
                        answered &&
                          chosen &&
                          !rightOption &&
                          "border-danger/50 bg-danger-soft text-danger",
                        answered &&
                          !chosen &&
                          !rightOption &&
                          "border-border bg-surface text-ink-muted opacity-70",
                      )}
                    >
                      <EnText>{option}</EnText>
                      {answered && rightOption ? (
                        <CheckCircle2 className="size-4 shrink-0" aria-hidden="true" />
                      ) : answered && chosen && !rightOption ? (
                        <XCircle className="size-4 shrink-0" aria-hidden="true" />
                      ) : null}
                    </button>
                  );
                })}
              </div>

              {answered ? (
                <div
                  className={cn(
                    "rounded-xl border px-3.5 py-2.5",
                    isCorrect
                      ? "border-success/35 bg-success-soft/60"
                      : "border-accent/35 bg-accent-soft/60",
                  )}
                >
                  <ArText as="p" className="text-xs font-medium text-ink">
                    {isCorrect ? "ممتاز! " : "خد بالك: "}
                    {quiz.explanationAr}
                  </ArText>
                </div>
              ) : null}
            </div>
          );
        })}
      </div>
    </div>
  );
}

export function GrammarVault() {
  const [notes, setNotes] = React.useState<GrammarNoteDto[]>([]);
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState<string | null>(null);
  const [cefr, setCefr] = React.useState<string>("All");

  const fetchGrammarNotes = React.useCallback(async (level: string) => {
    const params = new URLSearchParams();
    if (level !== "All") params.set("cefr", level);
    const response = await fetch(`/api/grammar?${params.toString()}`);
    if (!response.ok) {
      throw new Error("Failed to load grammar notes.");
    }
    const data = (await response.json()) as { notes?: GrammarNoteDto[] };
    return data.notes ?? [];
  }, []);

  const loadGrammar = React.useCallback(
    async (level = cefr) => {
      setLoading(true);
      setError(null);
      try {
        const loaded = await fetchGrammarNotes(level);
        setNotes(loaded);
      } catch {
        setError("Could not load grammar notes right now.");
      } finally {
        setLoading(false);
      }
    },
    [cefr, fetchGrammarNotes],
  );

  React.useEffect(() => {
    let active = true;
    void fetchGrammarNotes(cefr)
      .then((loaded) => {
        if (!active) return;
        setError(null);
        setNotes(loaded);
        setLoading(false);
      })
      .catch(() => {
        if (!active) return;
        setError("Could not load grammar notes right now.");
        setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [cefr, fetchGrammarNotes]);

  return (
    <div className="flex flex-col gap-5">
      <Card className="p-4">
        <div
          className="flex flex-wrap items-center gap-1.5"
          role="group"
          aria-label="Filter grammar notes by CEFR level"
        >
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
      </Card>

      {error ? (
        <Card className="border-danger/30 bg-danger-soft/50 p-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm font-medium text-danger">{error}</p>
            <Button variant="outline" size="sm" onClick={() => void loadGrammar()}>
              <RefreshCw className="size-3.5" aria-hidden="true" />
              Retry
            </Button>
          </div>
        </Card>
      ) : null}

      {loading ? (
        <div className="space-y-4">
          {[1, 2].map((skeleton) => (
            <Card key={skeleton} className="p-6">
              <div className="space-y-3">
                <div className="h-7 w-56 rounded bg-surface-muted motion-safe:animate-pulse" />
                <div className="h-24 w-full rounded bg-surface-muted motion-safe:animate-pulse" />
              </div>
            </Card>
          ))}
        </div>
      ) : notes.length === 0 ? (
        <Card className="p-8 text-center">
          <ArText as="p" className="text-base text-ink-muted text-center">
            مفيش قواعد بالمستوى ده حالياً. جرّب تختار All لعرض كل الشروحات.
          </ArText>
        </Card>
      ) : (
        <div className="space-y-6">
          {notes.map((note) => (
            <Card key={note.id} className="overflow-hidden">
              <CardHeader className="border-b border-border/80 bg-surface-muted/40">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <CardTitle className="text-xl">
                    <EnText>{note.title}</EnText>
                  </CardTitle>
                  <div className="flex items-center gap-2">
                    <Badge variant="primary" className="font-mono">
                      {note.cefrLevel}
                    </Badge>
                    <Badge variant="outline">{note.sourceType}</Badge>
                  </div>
                </div>
              </CardHeader>

              <CardContent className="space-y-5 pt-5">
                {/* Egyptian Arabic Explanation */}
                <div className="rounded-2xl border border-primary/20 bg-primary-soft/45 p-4">
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-primary">
                    الشرح بالمصري
                  </span>
                  <ArText as="p" className="mt-1.5 text-base text-ink">
                    {note.explanationAr}
                  </ArText>
                </div>

                {/* Common Arabic-Speaker Mistakes Comparison */}
                <div className="rounded-2xl border border-danger/25 bg-danger-soft/50 p-4">
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-danger">
                    <AlertTriangle className="size-4" aria-hidden="true" />
                    <span>Common Arabic-Speaker Mistakes · أخطاء شائعة</span>
                  </div>
                  <ArText as="p" className="mt-1.5 text-sm text-ink">
                    {note.commonMistakesAr}
                  </ArText>
                </div>

                {/* Everyday / Tech / IELTS Examples */}
                {note.examples.length > 0 ? (
                  <div className="space-y-2.5">
                    <h3 className="text-xs font-semibold uppercase tracking-wider text-ink-muted">
                      Everyday, Tech &amp; IELTS Examples
                    </h3>
                    <div className="grid gap-3">
                      {note.examples.map((ex, idx) => (
                        <div
                          key={`${note.id}-ex-${idx}`}
                          className="rounded-xl border border-border bg-surface-muted/35 p-3.5"
                        >
                          <div className="mb-1.5 flex items-center justify-between gap-2">
                            <Badge variant="outline" className="text-[11px] uppercase">
                              {ex.contextTag ?? "everyday"}
                            </Badge>
                            <AudioButton
                              text={ex.sentenceEn}
                              accent="US"
                              label="Listen"
                              size="sm"
                            />
                          </div>
                          <InteractiveText
                            text={ex.sentenceEn}
                            sourceType="grammar_vault"
                            className="text-sm leading-relaxed"
                          />
                          <ArText as="p" className="mt-1.5 text-xs text-ink-muted">
                            {ex.meaningAr}
                          </ArText>
                        </div>
                      ))}
                    </div>
                  </div>
                ) : null}

                {/* Embedded YouTube Explanation */}
                {note.youtubeVideoId ? (
                  <div className="space-y-2">
                    <div className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-ink-muted">
                      <PlayCircle className="size-4 text-primary" aria-hidden="true" />
                      <span>Video Explanation</span>
                    </div>
                    <div className="overflow-hidden rounded-2xl border border-border bg-canvas aspect-video">
                      <iframe
                        src={`https://www.youtube-nocookie.com/embed/${encodeURIComponent(note.youtubeVideoId)}`}
                        title={`${note.title} — Video Explanation`}
                        loading="lazy"
                        allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                        allowFullScreen
                        className="h-full w-full border-0"
                      />
                    </div>
                  </div>
                ) : null}

                {/* Interactive Inline Mini-Quiz */}
                <GrammarMiniQuizBlock items={note.miniQuiz} />
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
