"use client";

import * as React from "react";
import Link from "next/link";
import { toast } from "sonner";
import { FileUp, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Disclosure } from "@/components/ui/disclosure";
import {
  Drawer,
  DrawerContent,
  DrawerDescription,
  DrawerHeader,
  DrawerTitle,
} from "@/components/ui/drawer";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import type { CaptureResponse } from "@/lib/types/domain";

/** Where a saved phrase came from, told from its link. */
function sourceTypeOf(url: string): "manual" | "youtube" | "article" {
  if (!url) return "manual";
  return /^https?:\/\/((www|m|music)\.)?(youtube\.com|youtu\.be)\//i.test(url) ? "youtube" : "article";
}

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
    setErrorMessage(null);
  };

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setErrorMessage(null);

    const typed = text.trim();
    // A link pasted in the word field is a link.
    const typedIsLink = !url.trim() && /^https?:\/\/\S+$/i.test(typed);
    const trimmedText = typedIsLink ? "" : typed;
    const trimmedUrl = typedIsLink ? typed : url.trim();
    const trimmedContext = contextSentence.trim();

    if (!trimmedText && !trimmedUrl) {
      setErrorMessage("Type a word or paste a link first.");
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
        sourceType: sourceTypeOf(trimmedUrl),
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
          "Could not save this right now.";
        setErrorMessage(message);
        toast.error(message);
        return;
      }

      const captureResult = body as CaptureResponse;
      toast.success(
        captureResult.toastMessage || "Saved to your review.",
      );
      onCaptured?.(captureResult);
      if (typeof window !== "undefined") {
        window.dispatchEvent(new CustomEvent("fluency:vocab-updated"));
      }
      resetForm();
      onOpenChange(false);
    } catch {
      const fallbackMsg = "Could not save. Check your connection and try again.";
      setErrorMessage(fallbackMsg);
      toast.error(fallbackMsg);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Drawer open={open} onOpenChange={onOpenChange} autoFocus>
      <DrawerContent>
        <DrawerHeader className="pb-3">
          <DrawerTitle>Add a word</DrawerTitle>
          <DrawerDescription className="sr-only">
            Save a word or phrase, and it comes back in Review before you forget it.
          </DrawerDescription>
        </DrawerHeader>

        <form onSubmit={handleSubmit} className="flex flex-col gap-3 pb-2">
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
              placeholder="e.g. cut corners"
              aria-describedby={errorMessage ? errorId : undefined}
              aria-invalid={Boolean(errorMessage)}
              autoComplete="off"
              autoCapitalize="none"
              enterKeyHint="done"
            />
          </div>

          <Disclosure title="Add a sentence or link">
            <div className="flex flex-col gap-3">
              <div className="flex flex-col gap-1.5">
                <label htmlFor={contextId} className="text-sm font-medium text-ink">
                  Where you saw it
                </label>
                <Textarea
                  id={contextId}
                  name="contextSentence"
                  value={contextSentence}
                  onChange={(e) => setContextSentence(e.target.value)}
                  placeholder="Paste the sentence"
                  className="min-h-20"
                />
              </div>
              <div className="flex flex-col gap-1.5">
                <label htmlFor={urlId} className="text-sm font-medium text-ink">
                  Link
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
            </div>
          </Disclosure>

          {errorMessage ? (
            <p
              id={errorId}
              role="alert"
              className="rounded-xl border border-danger/30 bg-danger-soft px-3.5 py-2.5 text-sm text-danger"
            >
              {errorMessage}
            </p>
          ) : null}

          <div className="flex gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => onOpenChange(false)}
              disabled={submitting}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={submitting} className="flex-1 gap-2">
              {submitting ? <Loader2 className="size-4 animate-spin" aria-hidden="true" /> : null}
              {submitting ? "Saving…" : "Save"}
            </Button>
          </div>

          <Link
            href="/import"
            onClick={() => onOpenChange(false)}
            className="inline-flex min-h-11 items-center justify-center gap-2 text-sm font-semibold text-primary hover:underline"
          >
            <FileUp className="size-4 shrink-0" aria-hidden="true" />
            Import a lesson, PDF or page
          </Link>
        </form>
      </DrawerContent>
    </Drawer>
  );
}
