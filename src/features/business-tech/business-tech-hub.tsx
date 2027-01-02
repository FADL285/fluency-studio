"use client";

import * as React from "react";
import Link from "next/link";
import {
  Briefcase,
  Check,
  Copy,
  Loader2,
  Mic,
  Send,
  Sparkles,
} from "lucide-react";
import { toast } from "sonner";
import { AudioButton } from "@/components/interactive-text/audio-button";
import { InteractiveText } from "@/components/interactive-text/interactive-text";
import { SaveWordButton } from "@/components/interactive-text/save-word-button";
import { ArText, EnText } from "@/components/layout/bidi-text";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Disclosure } from "@/components/ui/disclosure";
import { Textarea } from "@/components/ui/textarea";
import type { BusinessWritingPrompt } from "@/lib/curriculum/types";
import { useCurriculum } from "@/lib/query/use-curriculum";
import type { NewWord } from "@/lib/query/saved-words";
import type { CefrLevel } from "@/lib/types/domain";
import { cn } from "@/lib/utils";
import { TrackError, TrackLoading } from "@/features/curriculum/track-state";
import { UnitList } from "@/features/curriculum/unit-row";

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

function wordToSave(phrase: {
  term: string;
  meaningAr: string;
  exampleEn: string;
  exampleAr?: string;
  ipa?: string;
  cefrLevel?: CefrLevel;
  tags: string[];
}): NewWord {
  return {
    term: phrase.term,
    ipa: phrase.ipa,
    primaryMeaningAr: phrase.meaningAr,
    register: "work_safe",
    region: "Both",
    cefrLevel: phrase.cefrLevel ?? "C1",
    sourceType: "business_tech",
    contextSentence: phrase.exampleEn,
    examples: [
      { sentenceEn: phrase.exampleEn, meaningAr: phrase.exampleAr ?? phrase.meaningAr, contextTag: "tech" },
    ],
    tags: phrase.tags,
  };
}

export function BusinessTechHub() {
  const track = useCurriculum("business_tech");
  if (track.isPending) return <TrackLoading />;
  if (!track.data) return <TrackError onRetry={() => void track.refetch()} />;

  return (
    <div className="space-y-4">
      <UnitList units={track.data.units ?? []} />
      <Link
        href="/speak?persona=swe_interviewer"
        className={buttonVariants({ variant: "outline", className: "w-full sm:w-auto" })}
      >
        <Mic className="size-4" aria-hidden="true" />
        Practice a job interview
      </Link>
      <Disclosure title="Fix a work message before you send it">
        <WritingCoach prompts={track.data.writingPrompts ?? []} />
      </Disclosure>
    </div>
  );
}

function WritingCoach({ prompts }: { prompts: BusinessWritingPrompt[] }) {
  const [selectedPromptId, setSelectedPromptId] =
    React.useState<string>("bwp-slack-update");
  const [targetTone, setTargetTone] =
    React.useState<string>("concise_diplomatic");
  const [draftText, setDraftText] = React.useState<string>("");
  const [isRewriting, setIsRewriting] = React.useState(false);
  const [rewriteResult, setRewriteResult] =
    React.useState<RewriteResultDto | null>(null);
  const [copiedRewrite, setCopiedRewrite] = React.useState(false);

  const activePrompt = React.useMemo(() => {
    return (
      prompts.find((p) => p.id === selectedPromptId) ?? prompts[0] ?? null
    );
  }, [prompts, selectedPromptId]);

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

  return (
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
            The AI rewrites it and explains why in Arabic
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

                    <SaveWordButton
                      word={wordToSave({
                        term: kp.phrase,
                        meaningAr: kp.meaningAr,
                        exampleEn: kp.exampleEn,
                        tags: ["business-tech", activePrompt?.category ?? "swe"],
                      })}
                      variant="outline"
                      className="w-full"
                    />
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      ) : null}
    </CardContent>
  </Card>
  );
}
