"use client";

import * as React from "react";
import Link from "next/link";
import {
  ArrowRight,
  BookmarkCheck,
  BookmarkPlus,
  Briefcase,
  Check,
  CheckCircle2,
  Copy,
  Loader2,
  Mic,
  RefreshCw,
  Send,
  Sparkles,
  Terminal,
} from "lucide-react";
import { toast } from "sonner";
import { AudioButton } from "@/components/interactive-text/audio-button";
import { InteractiveText } from "@/components/interactive-text/interactive-text";
import { ArText, EnText } from "@/components/layout/bidi-text";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Textarea } from "@/components/ui/textarea";
import type {
  BusinessWritingPrompt,
  CurriculumUnitDto,
} from "@/lib/curriculum/types";
import type { CaptureResponse } from "@/lib/types/domain";
import { cn } from "@/lib/utils";

interface CurriculumApiResponse {
  units: CurriculumUnitDto[];
  writingPrompts: BusinessWritingPrompt[];
}

interface RewriteResultDto {
  rewrittenEn: string;
  improvementsAr: string;
  keyPhrases: Array<{
    phrase: string;
    meaningAr: string;
    exampleEn: string;
  }>;
  cached?: boolean;
}

const TONE_OPTIONS = [
  { id: "concise_diplomatic", label: "Concise & Diplomatic" },
  { id: "warm_collaborative", label: "Warm & Collaborative" },
  { id: "executive_summary", label: "Executive Summary" },
  { id: "firm_pushback", label: "Firm Scope Pushback" },
] as const;

const SAMPLE_DRAFTS: Record<BusinessWritingPrompt["category"], string> = {
  slack_update:
    "Hi team, I finished the checkout page work today, but I am waiting the designer to approve error screen. Also there is bug in staging and I need backend team to check it quickly.",
  pr_review:
    "Your code is good mostly, but why you put fetch in useEffect without cleanup? Also res2 variable name is bad, please change it.",
  design_doc:
    "We should move all heavy filters from client to URL and Server Components. It makes page faster and link shareable, even though server gets more requests.",
  stakeholder_email:
    "Hi, we cannot add custom PDF export in 3 days before launch. If you want PDF now we must delay launch 4 days, or we do PDF next week.",
};

export function BusinessTechHub() {
  const [units, setUnits] = React.useState<CurriculumUnitDto[]>([]);
  const [prompts, setPrompts] = React.useState<BusinessWritingPrompt[]>([]);
  const [isLoading, setIsLoading] = React.useState(true);
  const [error, setError] = React.useState<string | null>(null);
  const [reloadToken, setReloadToken] = React.useState(0);

  // Async Writing Coach state
  const [selectedPromptId, setSelectedPromptId] =
    React.useState<string>("bwp-slack-update");
  const [targetTone, setTargetTone] =
    React.useState<string>("concise_diplomatic");
  const [draftText, setDraftText] = React.useState<string>("");
  const [isRewriting, setIsRewriting] = React.useState(false);
  const [rewriteResult, setRewriteResult] =
    React.useState<RewriteResultDto | null>(null);
  const [copiedRewrite, setCopiedRewrite] = React.useState(false);

  // Save to FSRS state
  const [savingTerms, setSavingTerms] = React.useState<Record<string, boolean>>(
    {},
  );
  const [savedTerms, setSavedTerms] = React.useState<Record<string, boolean>>(
    {},
  );

  React.useEffect(() => {
    const controller = new AbortController();

    async function loadBusinessTech() {
      try {
        const response = await fetch("/api/curriculum?track=business_tech", {
          signal: controller.signal,
        });
        const body = (await response.json().catch(() => null)) as
          | CurriculumApiResponse
          | { error?: string }
          | null;

        if (!response.ok) {
          setError(
            (body && "error" in body && body.error) ||
              "Could not load Business Tech units.",
          );
          setIsLoading(false);
          return;
        }

        const data = body as CurriculumApiResponse;
        setUnits(data.units ?? []);
        setPrompts(data.writingPrompts ?? []);
        if (data.writingPrompts?.length) {
          setSelectedPromptId((prev) =>
            data.writingPrompts.some((p) => p.id === prev)
              ? prev
              : data.writingPrompts[0].id,
          );
        }
        setError(null);
      } catch (err) {
        if (err instanceof DOMException && err.name === "AbortError") {
          return;
        }
        setError("Network error while loading Business Tech track.");
      } finally {
        if (!controller.signal.aborted) {
          setIsLoading(false);
        }
      }
    }

    void loadBusinessTech();
    return () => controller.abort();
  }, [reloadToken]);

  const activePrompt = React.useMemo(() => {
    return (
      prompts.find((p) => p.id === selectedPromptId) ?? prompts[0] ?? null
    );
  }, [prompts, selectedPromptId]);

  const handleSaveToFsrs = async (params: {
    term: string;
    meaningAr: string;
    exampleEn: string;
    exampleAr?: string;
    ipa?: string;
    cefrLevel?: CurriculumUnitDto["cefrLevel"];
    tags?: string[];
  }) => {
    const key = params.term.toLowerCase();
    setSavingTerms((prev) => ({ ...prev, [key]: true }));
    try {
      const response = await fetch("/api/vocab", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          term: params.term,
          ipa: params.ipa,
          primaryMeaningAr: params.meaningAr,
          register: "work_safe",
          region: "Both",
          cefrLevel: params.cefrLevel ?? "C1",
          sourceType: "business_tech",
          contextSentence: params.exampleEn,
          examples: [
            {
              sentenceEn: params.exampleEn,
              meaningAr: params.exampleAr ?? params.meaningAr,
              contextTag: "tech",
            },
          ],
          tags: params.tags ?? ["business-tech", "swe"],
        }),
      });

      const body = (await response.json().catch(() => null)) as
        | CaptureResponse
        | { error?: string }
        | null;

      if (!response.ok || !body || !("item" in body)) {
        toast.error(
          (body && "error" in body && body.error) ||
            "Could not save phrase to flashcards.",
        );
        return;
      }

      setSavedTerms((prev) => ({ ...prev, [key]: true }));
      toast.success(body.toastMessage);
    } catch {
      toast.error("Network error while saving phrase.");
    } finally {
      setSavingTerms((prev) => ({ ...prev, [key]: false }));
    }
  };

  const handleRewriteSubmit = async (
    event: React.FormEvent<HTMLFormElement>,
  ) => {
    event.preventDefault();
    if (!activePrompt) return;

    const cleanDraft = draftText.trim();
    if (cleanDraft.length < 5) {
      toast.error(
        "Write at least a sentence (or load a sample draft) to rewrite.",
      );
      return;
    }

    setIsRewriting(true);
    try {
      const response = await fetch("/api/business-tech/rewrite", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          category: activePrompt.category,
          draftText: cleanDraft,
          targetTone,
        }),
      });

      const body = (await response.json().catch(() => null)) as
        | RewriteResultDto
        | { error?: string }
        | null;

      if (!response.ok || !body || !("rewrittenEn" in body)) {
        toast.error(
          (body && "error" in body && body.error) ||
            "Could not rewrite your draft right now.",
        );
        return;
      }

      setRewriteResult(body);
      setCopiedRewrite(false);
    } catch {
      toast.error("Network error while contacting the SWE Writing Coach.");
    } finally {
      setIsRewriting(false);
    }
  };

  const handleCopyRewrite = async () => {
    if (!rewriteResult?.rewrittenEn) return;
    try {
      await navigator.clipboard.writeText(rewriteResult.rewrittenEn);
      setCopiedRewrite(true);
      toast.success("Copied polished Senior SWE text.");
    } catch {
      toast.error("Clipboard copy is unavailable in this browser.");
    }
  };

  if (isLoading) {
    return (
      <div className="flex min-h-[260px] flex-col items-center justify-center gap-3 rounded-2xl border border-border bg-surface p-8 text-center">
        <Loader2
          className="size-6 animate-spin text-primary"
          aria-hidden="true"
        />
        <p className="text-sm font-medium text-ink">
          Loading Senior SWE Business Tech track...
        </p>
      </div>
    );
  }

  if (error) {
    return (
      <Card>
        <CardContent className="flex flex-col items-start gap-3 p-6">
          <p className="text-sm font-medium text-danger">{error}</p>
          <Button
            variant="outline"
            onClick={() => {
              setIsLoading(true);
              setError(null);
              setReloadToken((n) => n + 1);
            }}
          >
            <RefreshCw className="size-4" aria-hidden="true" />
            Retry
          </Button>
        </CardContent>
      </Card>
    );
  }

  return (
    <div className="space-y-6">
      {/* SWE Interviewer Roleplay + Track Header */}
      <Card>
        <CardHeader className="gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant="primary" className="gap-1">
                <Terminal className="size-3" aria-hidden="true" />
                Senior SWE Communication
              </Badge>
              <Badge variant="mono">{units.length} units (BE.1–BE.7)</Badge>
            </div>
            <CardTitle>Business English for Software Engineers</CardTitle>
            <CardDescription>
              <ArText>
                دبلوماسية الكود ريفيو، تحديثات سلاك المختصرة، نقاشات الـ System
                Design، ورفض الـ Scope الزيادة باحترافية مع الـ PMs.
              </ArText>
            </CardDescription>
          </div>

          <Link
            href="/speak?persona=swe_interviewer"
            className="inline-flex min-h-11 shrink-0 items-center justify-center gap-2 rounded-xl bg-primary px-4 py-2.5 text-xs font-semibold text-primary-foreground shadow-xs transition-colors hover:bg-primary-hover"
          >
            <Mic className="size-4" aria-hidden="true" />
            <span>SWE Interviewer Roleplay</span>
          </Link>
        </CardHeader>
      </Card>

      {/* Interactive Async Engineering Writing Coach */}
      <Card className="border-primary/25">
        <CardHeader className="space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <Badge variant="accent" className="gap-1">
              <Sparkles className="size-3" aria-hidden="true" />
              Async Engineering Writing Coach
            </Badge>
            {activePrompt ? (
              <Button
                variant="ghost"
                size="sm"
                onClick={() => {
                  setDraftText(SAMPLE_DRAFTS[activePrompt.category]);
                  setRewriteResult(null);
                }}
              >
                Load Sample Draft
              </Button>
            ) : null}
          </div>
          <CardTitle>Polish Slack Updates, PR Reviews, RFCs &amp; Emails</CardTitle>
          <CardDescription>
            Write your rough draft below and get a crisp, diplomatic Senior SWE
            rewrite with Egyptian Arabic explanations.
          </CardDescription>
        </CardHeader>

        <CardContent className="space-y-4">
          {/* Prompt category selector */}
          <div
            role="group"
            aria-label="Engineering writing scenario"
            className="flex flex-wrap gap-2"
          >
            {prompts.map((prompt) => {
              const active = prompt.id === activePrompt?.id;
              return (
                <button
                  key={prompt.id}
                  type="button"
                  onClick={() => {
                    setSelectedPromptId(prompt.id);
                    setRewriteResult(null);
                  }}
                  aria-pressed={active}
                  className={cn(
                    "inline-flex min-h-11 cursor-pointer items-center gap-1.5 rounded-xl border px-3.5 py-2 text-xs font-semibold transition-colors",
                    active
                      ? "border-primary bg-primary-soft text-primary"
                      : "border-border bg-surface text-ink-muted hover:border-border-strong hover:text-ink",
                  )}
                >
                  <Briefcase className="size-3.5" aria-hidden="true" />
                  <span>{prompt.title}</span>
                </button>
              );
            })}
          </div>

          {activePrompt ? (
            <div className="rounded-xl border border-border bg-surface-muted/50 p-3.5">
              <ArText as="p" className="text-sm leading-relaxed text-ink">
                {activePrompt.scenarioAr}
              </ArText>
            </div>
          ) : null}

          <form onSubmit={handleRewriteSubmit} className="space-y-3">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-medium text-ink-muted">
                Target Tone:
              </span>
              {TONE_OPTIONS.map((tone) => {
                const active = targetTone === tone.id;
                return (
                  <button
                    key={tone.id}
                    type="button"
                    onClick={() => setTargetTone(tone.id)}
                    aria-pressed={active}
                    className={cn(
                      "min-h-9 cursor-pointer rounded-full border px-3 py-1 text-xs font-medium transition-colors",
                      active
                        ? "border-primary bg-primary text-primary-foreground"
                        : "border-border bg-surface text-ink-muted hover:text-ink",
                    )}
                  >
                    {tone.label}
                  </button>
                );
              })}
            </div>

            <Textarea
              value={draftText}
              onChange={(event) => setDraftText(event.target.value)}
              placeholder={
                activePrompt?.draftPlaceholder ??
                "Write your rough Slack update, PR comment, or stakeholder email..."
              }
              rows={4}
              aria-label="Engineering draft text"
            />

            <div className="flex flex-wrap items-center justify-between gap-3">
              <span className="text-xs text-ink-muted">
                Powered by Gemini 2.5 Flash + Egyptian SWE Demo Coach
              </span>
              <Button type="submit" variant="primary" disabled={isRewriting}>
                {isRewriting ? (
                  <>
                    <Loader2
                      className="size-4 animate-spin"
                      aria-hidden="true"
                    />
                    Rewriting...
                  </>
                ) : (
                  <>
                    <Send className="size-4" aria-hidden="true" />
                    Rewrite as Senior SWE
                  </>
                )}
              </Button>
            </div>
          </form>

          {rewriteResult ? (
            <div className="space-y-4 rounded-2xl border border-primary/25 bg-surface-elevated p-4 sm:p-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Badge variant="success">Polished Senior SWE Version</Badge>
                  {rewriteResult.cached ? (
                    <Badge variant="outline" className="text-[11px]">
                      Cached
                    </Badge>
                  ) : null}
                </div>
                <div className="flex items-center gap-2">
                  <AudioButton
                    text={rewriteResult.rewrittenEn}
                    accent="US"
                    label="Listen"
                    size="sm"
                  />
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={handleCopyRewrite}
                  >
                    {copiedRewrite ? (
                      <>
                        <Check className="size-3.5" aria-hidden="true" />
                        Copied
                      </>
                    ) : (
                      <>
                        <Copy className="size-3.5" aria-hidden="true" />
                        Copy
                      </>
                    )}
                  </Button>
                </div>
              </div>

              <div className="rounded-xl border border-border bg-surface p-3.5">
                <InteractiveText
                  text={rewriteResult.rewrittenEn}
                  sourceType="business_tech_rewrite"
                  className="text-sm leading-relaxed"
                />
              </div>

              <div className="rounded-xl border border-accent/25 bg-accent-soft/45 p-3.5">
                <p className="mb-1 text-xs font-semibold uppercase tracking-wider text-accent-ink">
                  Why This Works Better
                </p>
                <ArText as="p" className="text-sm leading-relaxed text-ink">
                  {rewriteResult.improvementsAr}
                </ArText>
              </div>

              <div className="space-y-2.5">
                <p className="text-xs font-semibold uppercase tracking-wider text-ink-muted">
                  Key Phrases to Keep
                </p>
                <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
                  {rewriteResult.keyPhrases.map((kp) => {
                    const key = kp.phrase.toLowerCase();
                    const isSaving = Boolean(savingTerms[key]);
                    const isSaved = Boolean(savedTerms[key]);

                    return (
                      <div
                        key={kp.phrase}
                        className="flex flex-col justify-between gap-2.5 rounded-xl border border-border bg-surface p-3"
                      >
                        <div className="space-y-1.5">
                          <div className="flex items-center justify-between gap-2">
                            <EnText className="text-sm font-bold text-primary">
                              {kp.phrase}
                            </EnText>
                            <AudioButton
                              text={kp.phrase}
                              accent="US"
                              label=""
                              size="sm"
                              variant="ghost"
                            />
                          </div>
                          <ArText as="p" className="text-xs font-medium text-ink">
                            {kp.meaningAr}
                          </ArText>
                          <InteractiveText
                            text={kp.exampleEn}
                            sourceType="business_tech_phrase"
                            className="text-xs leading-relaxed text-ink-muted"
                          />
                        </div>

                        <Button
                          variant={isSaved ? "soft" : "outline"}
                          size="sm"
                          disabled={isSaving}
                          onClick={() =>
                            handleSaveToFsrs({
                              term: kp.phrase,
                              meaningAr: kp.meaningAr,
                              exampleEn: kp.exampleEn,
                              tags: ["business-tech", activePrompt?.category ?? "swe"],
                            })
                          }
                          className="w-full"
                        >
                          {isSaving ? (
                            <Loader2
                              className="size-3.5 animate-spin"
                              aria-hidden="true"
                            />
                          ) : isSaved ? (
                            <>
                              <BookmarkCheck
                                className="size-3.5"
                                aria-hidden="true"
                              />
                              Saved
                            </>
                          ) : (
                            <>
                              <BookmarkPlus
                                className="size-3.5"
                                aria-hidden="true"
                              />
                              Save to FSRS
                            </>
                          )}
                        </Button>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          ) : null}
        </CardContent>
      </Card>

      {/* BE.1 - BE.7 Units */}
      <div className="space-y-4">
        {units.map((unit) => {
          const isCompleted = unit.status === "completed";

          return (
            <Card key={unit.id}>
              <CardHeader className="gap-3 sm:flex-row sm:items-start sm:justify-between">
                <div className="space-y-1.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge variant="primary" className="font-mono">
                      {unit.cefrLevel} · BE.{unit.orderIndex}
                    </Badge>
                    {isCompleted ? (
                      <Badge variant="success" className="gap-1">
                        <CheckCircle2 className="size-3" aria-hidden="true" />
                        Completed
                      </Badge>
                    ) : null}
                  </div>
                  <CardTitle>
                    <EnText>{unit.title}</EnText>
                  </CardTitle>
                  <ArText
                    as="p"
                    className="text-sm leading-relaxed text-ink-muted"
                  >
                    {unit.descriptionAr}
                  </ArText>
                </div>

                <Link
                  href={`/learn/${encodeURIComponent(unit.id)}`}
                  className="inline-flex min-h-11 shrink-0 items-center justify-center gap-1.5 rounded-xl border border-border-strong bg-surface px-4 py-2 text-xs font-semibold text-ink transition-colors hover:bg-surface-muted"
                >
                  <span>Full Lesson &amp; Quiz</span>
                  <ArrowRight className="size-3.5" aria-hidden="true" />
                </Link>
              </CardHeader>

              <CardContent className="grid grid-cols-1 gap-3 md:grid-cols-2">
                {unit.vocab.map((phrase) => {
                  const key = phrase.term.toLowerCase();
                  const isSaving = Boolean(savingTerms[key]);
                  const isSaved = Boolean(savedTerms[key]);

                  return (
                    <div
                      key={`${unit.id}-${phrase.term}`}
                      className="flex flex-col justify-between gap-3 rounded-xl border border-border bg-surface-muted/40 p-3.5"
                    >
                      <div className="space-y-2">
                        <div className="flex flex-wrap items-start justify-between gap-2">
                          <div>
                            <EnText className="text-sm font-bold text-ink">
                              {phrase.term}
                            </EnText>
                            <EnText className="block font-mono text-[11px] text-primary">
                              {phrase.ipa}
                            </EnText>
                          </div>
                          <div className="flex items-center gap-1.5">
                            <AudioButton
                              text={phrase.term}
                              accent="US"
                              label="US"
                              size="sm"
                            />
                            <AudioButton
                              text={phrase.exampleEn}
                              accent="US"
                              label="Ex"
                              size="sm"
                              variant="outline"
                            />
                          </div>
                        </div>

                        <ArText
                          as="p"
                          className="text-xs font-semibold text-ink"
                        >
                          {phrase.meaningAr}
                        </ArText>

                        <InteractiveText
                          text={phrase.exampleEn}
                          sourceType="business_tech"
                          className="text-xs leading-relaxed"
                        />
                        <ArText as="p" className="text-[11px] text-ink-muted">
                          {phrase.exampleAr}
                        </ArText>
                      </div>

                      <Button
                        variant={isSaved ? "soft" : "outline"}
                        size="sm"
                        disabled={isSaving}
                        onClick={() =>
                          handleSaveToFsrs({
                            term: phrase.term,
                            meaningAr: phrase.meaningAr,
                            exampleEn: phrase.exampleEn,
                            exampleAr: phrase.exampleAr,
                            ipa: phrase.ipa,
                            cefrLevel: unit.cefrLevel,
                            tags: ["business-tech", unit.slug],
                          })
                        }
                        className="w-full"
                      >
                        {isSaving ? (
                          <Loader2
                            className="size-3.5 animate-spin"
                            aria-hidden="true"
                          />
                        ) : isSaved ? (
                          <>
                            <BookmarkCheck
                              className="size-3.5"
                              aria-hidden="true"
                            />
                            Saved to FSRS
                          </>
                        ) : (
                          <>
                            <BookmarkPlus
                              className="size-3.5"
                              aria-hidden="true"
                            />
                            Save to FSRS
                          </>
                        )}
                      </Button>
                    </div>
                  );
                })}
              </CardContent>
            </Card>
          );
        })}
      </div>
    </div>
  );
}
