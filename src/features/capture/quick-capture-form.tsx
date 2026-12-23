"use client";

import * as React from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import {
  ArrowRight,
  CheckCircle2,
  FileUp,
  Flame,
  Link2,
  Loader2,
  PlusCircle,
  Sparkles,
  Tag,
} from "lucide-react";
import { toast } from "sonner";
import { AudioButton } from "@/components/interactive-text/audio-button";
import { InteractiveText } from "@/components/interactive-text/interactive-text";
import { useStudioSession } from "@/components/layout/studio-session";
import { ArText, EnText } from "@/components/layout/bidi-text";
import { PendingExplanation } from "@/components/layout/pending-explanation";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import type { CaptureResponse } from "@/lib/types/domain";
import { cn } from "@/lib/utils";

const SOURCE_OPTIONS = [
  { value: "manual", label: "Manual" },
  { value: "capture", label: "Share / Capture" },
  { value: "youtube", label: "YouTube" },
  { value: "gemini_app", label: "Gemini App" },
  { value: "article", label: "Article" },
  { value: "podcast", label: "Podcast" },
] as const;

export interface QuickCaptureFormProps {
  initialTitle?: string;
  initialText?: string;
  initialUrl?: string;
}

function resolveSharedPrefill(params: {
  title?: string;
  text?: string;
  url?: string;
}) {
  const rawTitle = params.title?.trim() ?? "";
  const rawText = params.text?.trim() ?? "";
  const rawUrl = params.url?.trim() ?? "";

  let nextUrl = rawUrl;
  let nextText = rawText;
  let nextContext = "";

  if (!nextUrl && /^https?:\/\//i.test(rawText)) {
    nextUrl = rawText;
    nextText = rawTitle;
  } else if (rawTitle && !rawText) {
    nextText = rawTitle;
  } else if (rawTitle && rawText && rawText.length > 90) {
    nextText = rawTitle;
    nextContext = rawText;
  }

  const hasShareParams = Boolean(rawTitle || rawText || rawUrl);
  return {
    text: nextText,
    url: nextUrl,
    contextSentence: nextContext,
    sourceType: hasShareParams ? "capture" : "manual",
    fromShare: hasShareParams,
  };
}

export function QuickCaptureForm({
  initialTitle,
  initialText,
  initialUrl,
}: QuickCaptureFormProps) {
  const { isDemoMode, refreshSession } = useStudioSession();
  const searchParams = useSearchParams();

  const initialResolved = React.useMemo(
    () =>
      resolveSharedPrefill({
        title: searchParams.get("title") ?? initialTitle,
        text: searchParams.get("text") ?? initialText,
        url: searchParams.get("url") ?? initialUrl,
      }),
    [initialText, initialTitle, initialUrl, searchParams],
  );

  const [text, setText] = React.useState(initialResolved.text);
  const [url, setUrl] = React.useState(initialResolved.url);
  const [contextSentence, setContextSentence] = React.useState(
    initialResolved.contextSentence,
  );
  const [tagsInput, setTagsInput] = React.useState("");
  const [sourceType, setSourceType] = React.useState(initialResolved.sourceType);
  const fromShare = initialResolved.fromShare;
  const [submitting, setSubmitting] = React.useState(false);
  const [errorMessage, setErrorMessage] = React.useState<string | null>(null);
  const [result, setResult] = React.useState<CaptureResponse | null>(null);

  const textId = React.useId();
  const contextId = React.useId();
  const urlId = React.useId();
  const tagsId = React.useId();

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setErrorMessage(null);

    const trimmedText = text.trim();
    const trimmedUrl = url.trim();
    const trimmedContext = contextSentence.trim();
    const tags = tagsInput
      .split(",")
      .map((t) => t.trim())
      .filter(Boolean);

    if (!trimmedText && !trimmedUrl) {
      setErrorMessage("Enter an English word, phrase, or valid URL to capture.");
      return;
    }

    setSubmitting(true);
    try {
      const headers: Record<string, string> = {
        "Content-Type": "application/json",
      };
      if (isDemoMode) {
        headers.Authorization = "Bearer fs_demo_local_key_2026";
      }

      const payload: Record<string, unknown> = {
        sourceType,
      };
      if (trimmedText) payload.text = trimmedText;
      if (trimmedUrl) payload.url = trimmedUrl;
      if (trimmedContext) payload.contextSentence = trimmedContext;
      if (tags.length > 0) payload.tags = tags;

      const response = await fetch("/api/capture", {
        method: "POST",
        headers,
        body: JSON.stringify(payload),
      });

      const body = (await response.json().catch(() => null)) as
        | CaptureResponse
        | { error?: string; message?: string }
        | null;

      if (!response.ok) {
        const msg =
          (body && "error" in body && body.error) ||
          (body && "message" in body && body.message) ||
          "Could not capture this item right now.";
        setErrorMessage(msg);
        toast.error(msg);
        return;
      }

      const captureRes = body as CaptureResponse;
      setResult(captureRes);
      toast.success(captureRes.toastMessage);
      void refreshSession();
      if (typeof window !== "undefined") {
        window.dispatchEvent(new CustomEvent("fluency:vocab-updated"));
      }
    } catch {
      const msg = "Network error while saving to your vault.";
      setErrorMessage(msg);
      toast.error(msg);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-6">
      <header className="space-y-1.5 border-b border-border pb-5">
        <div className="flex flex-wrap items-center gap-2">
          <Badge variant="primary" className="gap-1">
            <Sparkles className="size-3" aria-hidden="true" />
            Quick Capture &amp; PWA Share Target
          </Badge>
          {fromShare ? (
            <Badge variant="accent">Pre-filled from Share Sheet</Badge>
          ) : null}
        </div>
        <h1 className="font-display text-3xl font-bold tracking-tight text-ink">
          Capture English in Context
        </h1>
        <p className="text-sm text-ink-muted leading-relaxed">
          Save a word, idiom, or link. Fluency Studio enriches it with Egyptian
          Arabic nuance, deduplicates by lemma, and boosts Struggle Signal if
          you already saved it.
        </p>
      </header>

      {fromShare && url.trim() ? (
        <Link
          href={`/import?url=${encodeURIComponent(url.trim())}`}
          className="flex min-h-11 items-center gap-3 rounded-2xl border border-primary/30 bg-primary-soft/40 px-4 py-3 text-sm text-ink transition-colors hover:bg-primary-soft"
        >
          <FileUp className="size-4 shrink-0 text-primary" aria-hidden="true" />
          <span className="min-w-0 flex-1">
            <span className="block font-medium">Import the whole page instead</span>
            <span className="block text-xs text-ink-muted">
              Find words and grammar to review from this link
            </span>
          </span>
          <ArrowRight className="size-4 shrink-0 text-primary" aria-hidden="true" />
        </Link>
      ) : null}

      <Card>
        <CardHeader>
          <CardTitle>Add to Vault</CardTitle>
          <CardDescription>
            Try an idiom like{" "}
            <button
              type="button"
              onClick={() => {
                setText("play it by ear");
                setContextSentence(
                  "Let's see how tomorrow's client call goes and play it by ear.",
                );
                setTagsInput("speaking, idiom");
              }}
              className="cursor-pointer font-mono text-xs text-primary underline underline-offset-2"
            >
              play it by ear
            </button>{" "}
            or{" "}
            <button
              type="button"
              onClick={() => {
                setText("cut corners");
                setContextSentence(
                  "Never cut corners on automated tests before a release.",
                );
                setTagsInput("work, tech");
              }}
              className="cursor-pointer font-mono text-xs text-primary underline underline-offset-2"
            >
              cut corners
            </button>{" "}
            to see Smart Deduplication &amp; FSRS boost in action.
          </CardDescription>
        </CardHeader>

        <CardContent>
          <form onSubmit={handleSubmit} className="flex flex-col gap-4">
            <div className="flex flex-col gap-1.5">
              <label htmlFor={textId} className="text-sm font-medium text-ink">
                Word, idiom, or expression
              </label>
              <Input
                id={textId}
                name="text"
                value={text}
                onChange={(e) => {
                  setText(e.target.value);
                  if (errorMessage) setErrorMessage(null);
                }}
                placeholder="e.g. cut to the chase, bottleneck, barring"
              />
            </div>

            <div className="flex flex-col gap-1.5">
              <label htmlFor={contextId} className="text-sm font-medium text-ink">
                Context sentence{" "}
                <span className="font-normal text-ink-muted">(optional)</span>
              </label>
              <Textarea
                id={contextId}
                name="contextSentence"
                value={contextSentence}
                onChange={(e) => setContextSentence(e.target.value)}
                placeholder="Paste the exact sentence where you heard or read it..."
                className="min-h-22"
              />
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div className="flex flex-col gap-1.5">
                <label
                  htmlFor={urlId}
                  className="flex items-center gap-1.5 text-sm font-medium text-ink"
                >
                  <Link2 className="size-3.5 text-ink-muted" aria-hidden="true" />
                  Source URL{" "}
                  <span className="font-normal text-ink-muted">(optional)</span>
                </label>
                <Input
                  id={urlId}
                  name="url"
                  type="url"
                  inputMode="url"
                  autoCapitalize="none"
                  spellCheck={false}
                  value={url}
                  onChange={(e) => {
                    setUrl(e.target.value);
                    if (errorMessage) setErrorMessage(null);
                  }}
                  placeholder="https://youtube.com/watch?v=..."
                />
              </div>

              <div className="flex flex-col gap-1.5">
                <label
                  htmlFor={tagsId}
                  className="flex items-center gap-1.5 text-sm font-medium text-ink"
                >
                  <Tag className="size-3.5 text-ink-muted" aria-hidden="true" />
                  Tags{" "}
                  <span className="font-normal text-ink-muted">
                    (comma-separated)
                  </span>
                </label>
                <Input
                  id={tagsId}
                  name="tags"
                  value={tagsInput}
                  onChange={(e) => setTagsInput(e.target.value)}
                  placeholder="ielts, tech, speaking"
                />
              </div>
            </div>

            <fieldset className="flex flex-col gap-2">
              <legend className="text-sm font-medium text-ink">Source</legend>
              <div className="flex flex-wrap gap-2">
                {SOURCE_OPTIONS.map((option) => {
                  const selected = sourceType === option.value;
                  return (
                    <button
                      key={option.value}
                      type="button"
                      aria-pressed={selected}
                      onClick={() => setSourceType(option.value)}
                      className={cn(
                        "min-h-10 cursor-pointer rounded-full border px-3.5 py-1.5 text-xs font-medium transition-colors",
                        selected
                          ? "border-primary bg-primary-soft text-primary"
                          : "border-border bg-surface-muted text-ink-muted hover:border-border-strong hover:text-ink",
                      )}
                    >
                      {option.label}
                    </button>
                  );
                })}
              </div>
            </fieldset>

            {errorMessage ? (
              <p
                role="alert"
                className="rounded-xl border border-danger/30 bg-danger-soft px-3.5 py-2.5 text-sm text-danger"
              >
                {errorMessage}
              </p>
            ) : null}

            <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
              <Link
                href="/vault?tab=vocab"
                className="text-sm font-medium text-ink-muted hover:text-primary"
              >
                View Vocab Vault →
              </Link>
              <Button type="submit" disabled={submitting} className="gap-2">
                {submitting ? (
                  <>
                    <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                    Enriching &amp; Saving…
                  </>
                ) : (
                  <>
                    <PlusCircle className="size-4" aria-hidden="true" />
                    Capture &amp; Schedule FSRS
                  </>
                )}
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>

      {/* Structured Egyptian Arabic Result Card */}
      {result ? (
        <Card className="border-primary/30 bg-gradient-to-br from-surface to-primary-soft/30">
          <CardHeader className="border-b border-border/70">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                {result.status === "deduplicated" ? (
                  <Badge variant="accent" className="gap-1">
                    <Flame className="size-3.5" aria-hidden="true" />
                    Smart Dedup · Boosted ({result.item.lookupStruggleCount}x)
                  </Badge>
                ) : (
                  <Badge variant="success" className="gap-1">
                    <CheckCircle2 className="size-3.5" aria-hidden="true" />
                    Saved to Vault
                  </Badge>
                )}
                {result.item.cefrLevel ? (
                  <Badge variant="mono">{result.item.cefrLevel}</Badge>
                ) : null}
              </div>

              <div className="flex items-center gap-1.5">
                <AudioButton
                  text={result.item.term}
                  accent="US"
                  label="US"
                  size="sm"
                />
                <AudioButton
                  text={result.item.term}
                  accent="UK"
                  label="UK"
                  size="sm"
                  variant="outline"
                />
              </div>
            </div>

            <div className="pt-2">
              <CardTitle className="text-2xl">
                <EnText>{result.item.term}</EnText>
              </CardTitle>
              {result.item.ipa ? (
                <EnText as="p" className="mt-0.5 font-mono text-xs text-ink-muted">
                  {result.item.ipa}
                </EnText>
              ) : null}
              <p className="mt-1.5 text-xs font-medium text-primary">
                {result.toastMessage}
              </p>
            </div>
          </CardHeader>

          <CardContent className="space-y-4 pt-5">
            <div className="rounded-2xl border border-primary/25 bg-primary-soft/55 p-4">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-primary">
                المعنى بالمصري
              </span>
              {result.item.primaryMeaningAr ? (
                <ArText as="p" className="mt-1 text-lg font-bold text-ink">
                  {result.item.primaryMeaningAr}
                </ArText>
              ) : (
                <PendingExplanation />
              )}
              {result.item.nuanceAr ? (
                <ArText as="p" className="mt-1.5 text-sm text-ink-muted">
                  {result.item.nuanceAr}
                </ArText>
              ) : null}
            </div>

            {result.item.mnemonicAr ? (
              <div className="rounded-2xl border border-accent/30 bg-accent-soft/60 p-4">
                <span className="text-xs font-semibold text-accent-ink">
                  حيلة للحفظ
                </span>
                <ArText as="p" className="mt-1 text-sm text-ink">
                  {result.item.mnemonicAr}
                </ArText>
              </div>
            ) : null}

            {result.item.examples.length > 0 ? (
              <div className="space-y-2">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-ink-muted">
                  Examples
                </h3>
                {/* Newest last: a re-capture appends its examples after the saved ones. */}
                {result.item.examples.slice(-2).map((ex, idx) => (
                  <div
                    key={`${idx}-${ex.sentenceEn.slice(0, 12)}`}
                    className="rounded-xl border border-border bg-surface p-3"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <InteractiveText
                        text={ex.sentenceEn}
                        sourceType="capture_result"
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
                    <ArText as="p" className="mt-1 text-xs text-ink-muted">
                      {ex.meaningAr}
                    </ArText>
                  </div>
                ))}
              </div>
            ) : null}

            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-3">
              <span className="text-xs text-ink-muted">
                FSRS Next Due:{" "}
                <span className="font-mono text-ink">
                  {new Date(result.card.due).toLocaleString()}
                </span>
              </span>
              <Link
                href="/vault"
                className="inline-flex min-h-10 items-center gap-1.5 rounded-xl bg-primary px-4 py-2 text-xs font-semibold text-primary-foreground hover:bg-primary-hover"
              >
                Open Review Queue
                <ArrowRight className="size-3.5" aria-hidden="true" />
              </Link>
            </div>
          </CardContent>
        </Card>
      ) : null}
    </div>
  );
}
