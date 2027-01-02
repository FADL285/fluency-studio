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
function sourceTypeOf(url: string): "manual" | "youtube" | "podcast" | "gemini_app" | "article" {
  if (!url) return "manual";
  if (!URL.canParse(url)) return "article";
  const { hostname, pathname } = new URL(url);
  if (/^((www|m|music)\.)?(youtube\.com|youtu\.be)$/.test(hostname)) return "youtube";
  if (hostname === "podcasts.apple.com") return "podcast";
  if (hostname === "open.spotify.com" && /^\/(episode|show)\//.test(pathname)) return "podcast";
  if (hostname === "gemini.google.com" || (hostname === "g.co" && pathname.startsWith("/gemini/"))) return "gemini_app";
  return "article";
}

/**
 * A whole text that is one link: with https, or a lowercase site followed by a path, port or
 * query ("youtu.be/abc"). "e.g.", "and/or", "B.Sc/M.Sc" and "Node.js/React" are text.
 */
const LINK_ONLY = /^([Hh][Tt][Tt][Pp][Ss]?:\/\/\S+|([a-z\d-]+\.)+([a-z]{2,}|xn--[a-z\d-]+)(:\d+(\/\S*)?|\/\S*|[?#]\S+))$/;

/** The typed link as an address, or null when it isn't one. People leave out the https. */
function readLink(typed: string): string | null {
  const link = /^[a-z][a-z\d+.-]*:\/\//i.test(typed) ? typed : `https://${typed}`;
  if (/\s/.test(typed) || !URL.canParse(link)) return null;
  const { protocol, hostname, username } = new URL(link);
  // With a username it is an email address.
  return /^https?:$/.test(protocol) && !username && hostname.includes(".") ? link : null;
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
  // Enter still submits while the button is off, and a second save would boost the word.
  const savingRef = React.useRef(false);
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

  // A swipe or Back can be a slip, so only Cancel drops what was typed. The folded section
  // opens by itself when it still holds something.
  const handleCancel = () => {
    resetForm();
    onOpenChange(false);
  };

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (savingRef.current) return;
    setErrorMessage(null);

    const typed = text.trim();
    // A link pasted in the word field is a link.
    const typedIsLink = LINK_ONLY.test(typed);
    if (typedIsLink && url.trim()) {
      setErrorMessage("There are two links here. Keep one of them.");
      return;
    }
    const trimmedText = typedIsLink ? "" : typed;
    const typedUrl = typedIsLink ? typed : url.trim();
    const trimmedUrl = typedUrl && readLink(typedUrl);
    const trimmedContext = contextSentence.trim();

    if (trimmedUrl === null) {
      setErrorMessage("That link doesn't look right. Check it, or remove it.");
      return;
    }
    if (!trimmedText && !trimmedUrl) {
      setErrorMessage("Type a word or paste a link first.");
      return;
    }

    savingRef.current = true;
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
      savingRef.current = false;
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

        {/* The browser can't point at a wrong link in a folded section, so the sheet says it. */}
        <form noValidate onSubmit={handleSubmit} className="flex flex-col gap-3 pb-2">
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
              readOnly={submitting}
              autoComplete="off"
              autoCapitalize="none"
              enterKeyHint="done"
            />
          </div>

          <Disclosure title="Add a sentence or link" defaultOpen={Boolean(url || contextSentence)}>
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
                  readOnly={submitting}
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
                  readOnly={submitting}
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
              onClick={handleCancel}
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
