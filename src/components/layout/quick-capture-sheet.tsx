"use client";

import * as React from "react";
import Link from "next/link";
import { toast } from "sonner";
import { FileUp, Link2, Loader2, PlusCircle, Sparkles } from "lucide-react";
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
import { Textarea } from "@/components/ui/textarea";
import type { CaptureResponse } from "@/lib/types/domain";
import { cn } from "@/lib/utils";

const SOURCE_OPTIONS = [
  { value: "manual", label: "Manual Note" },
  { value: "youtube", label: "YouTube" },
  { value: "gemini_app", label: "Gemini / AI" },
  { value: "article", label: "Article" },
  { value: "podcast", label: "Podcast" },
] as const;

export interface QuickCaptureSheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  isDemoMode?: boolean;
  onCaptured?: (result: CaptureResponse) => void;
}

export function QuickCaptureSheet({
  open,
  onOpenChange,
  isDemoMode = false,
  onCaptured,
}: QuickCaptureSheetProps) {
  const [text, setText] = React.useState("");
  const [url, setUrl] = React.useState("");
  const [contextSentence, setContextSentence] = React.useState("");
  const [sourceType, setSourceType] = React.useState<string>("manual");
  const [submitting, setSubmitting] = React.useState(false);
  const [errorMessage, setErrorMessage] = React.useState<string | null>(null);

  const textId = React.useId();
  const urlId = React.useId();
  const contextId = React.useId();
  const errorId = React.useId();

  const resetForm = () => {
    setText("");
    setUrl("");
    setContextSentence("");
    setSourceType("manual");
    setErrorMessage(null);
  };

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setErrorMessage(null);

    const trimmedText = text.trim();
    const trimmedUrl = url.trim();
    const trimmedContext = contextSentence.trim();

    if (!trimmedText && !trimmedUrl) {
      setErrorMessage("Enter a word, phrase, or source URL to capture.");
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

      const payload: Record<string, string> = {
        sourceType,
      };
      if (trimmedText) payload.text = trimmedText;
      if (trimmedUrl) payload.url = trimmedUrl;
      if (trimmedContext) payload.contextSentence = trimmedContext;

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
        const message =
          (body && "error" in body && body.error) ||
          (body && "message" in body && body.message) ||
          "Could not capture this note right now.";
        setErrorMessage(message);
        toast.error(message);
        return;
      }

      const captureResult = body as CaptureResponse;
      toast.success(
        captureResult.toastMessage || "Captured & added to your FSRS vault!",
      );
      onCaptured?.(captureResult);
      if (typeof window !== "undefined") {
        window.dispatchEvent(new CustomEvent("fluency:vocab-updated"));
      }
      resetForm();
      onOpenChange(false);
    } catch {
      const fallbackMsg = "Network error while saving to your vault.";
      setErrorMessage(fallbackMsg);
      toast.error(fallbackMsg);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Drawer open={open} onOpenChange={onOpenChange}>
      <DrawerContent>
        <DrawerHeader>
          <div className="flex items-center gap-2 text-xs font-medium uppercase tracking-wider text-primary">
            <Sparkles className="size-3.5" aria-hidden="true" />
            Quick Capture Inbox
          </div>
          <DrawerTitle>Save a phrase or link to your Vault</DrawerTitle>
          <DrawerDescription>
            Drop in an expression you just heard or a URL. Duplicates boost your
            FSRS priority automatically.
          </DrawerDescription>
        </DrawerHeader>

        <Link
          href="/import"
          onClick={() => onOpenChange(false)}
          className="mb-4 flex min-h-11 items-center gap-3 rounded-xl border border-border bg-surface-muted px-3.5 py-2.5 text-sm text-ink transition-colors hover:border-primary/40 hover:bg-primary-soft/40"
        >
          <FileUp className="size-4 shrink-0 text-primary" aria-hidden="true" />
          <span className="min-w-0 flex-1">
            <span className="block font-medium">Import a lesson, PDF or page</span>
            <span className="block text-xs text-ink-muted">
              Find words and grammar to review, skipping what you already have
            </span>
          </span>
        </Link>

        <form onSubmit={handleSubmit} className="flex flex-col gap-4 pb-2">
          <div className="flex flex-col gap-1.5">
            <label htmlFor={textId} className="text-sm font-medium text-ink">
              Word, idiom, or sentence
            </label>
            <Input
              id={textId}
              name="text"
              value={text}
              onChange={(e) => {
                setText(e.target.value);
                if (errorMessage) setErrorMessage(null);
              }}
              placeholder="e.g. play it by ear, bottleneck, cut corners"
              aria-describedby={errorMessage ? errorId : undefined}
              aria-invalid={Boolean(errorMessage)}
              enterKeyHint="next"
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
              placeholder="Paste the exact sentence or moment where you saw it..."
              className="min-h-20"
            />
          </div>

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
              enterKeyHint="done"
            />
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
              id={errorId}
              role="alert"
              className="rounded-xl border border-danger/30 bg-danger-soft px-3.5 py-2.5 text-sm text-danger"
            >
              {errorMessage}
            </p>
          ) : null}

          <DrawerFooter className="px-0">
            <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <Button
                type="button"
                variant="outline"
                onClick={() => onOpenChange(false)}
                disabled={submitting}
              >
                Cancel
              </Button>
              <Button type="submit" disabled={submitting} className="gap-2">
                {submitting ? (
                  <>
                    <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                    Saving to Vault…
                  </>
                ) : (
                  <>
                    <PlusCircle className="size-4" aria-hidden="true" />
                    Capture &amp; Schedule FSRS
                  </>
                )}
              </Button>
            </div>
          </DrawerFooter>
        </form>
      </DrawerContent>
    </Drawer>
  );
}
