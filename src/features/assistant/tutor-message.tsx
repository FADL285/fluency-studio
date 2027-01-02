"use client";

import { AlertCircle, Loader2, RotateCcw } from "lucide-react";
import type { PendingReply } from "@/features/assistant/use-tutor-chat";
import { AudioButton } from "@/components/interactive-text/audio-button";
import { InteractiveText } from "@/components/interactive-text/interactive-text";
import { SaveWordButton } from "@/components/interactive-text/save-word-button";
import { ArText, EnText } from "@/components/layout/bidi-text";
import { Button } from "@/components/ui/button";
import type { SuggestedWord, TutorMessage } from "@/lib/assistant/types";

const REPLY_BUBBLE = "max-w-[94%] rounded-2xl border border-border bg-surface-muted/55 px-4 py-3 sm:max-w-[88%]";

/** Arabic with English examples in it. A line with no Arabic reads left to right, full stop included. */
function TutorText({ text }: { text: string }) {
  return (
    <div className="flex flex-col gap-1 text-sm leading-relaxed text-ink [overflow-wrap:anywhere]">
      {text.split("\n").map((line, index) => {
        if (!line.trim()) return <span key={index} className="h-2" />;
        const Line = /\p{Script=Arabic}/u.test(line) ? ArText : EnText;
        return (
          <Line as="p" key={index}>
            {line}
          </Line>
        );
      })}
    </div>
  );
}

export function Question({
  message,
  failure,
  onAskAgain,
}: {
  message: TutorMessage;
  /** Why there is no reply. Null when there is one, or one is on its way. */
  failure: string | null;
  /** Left out while another question is being answered. */
  onAskAgain?: () => void;
}) {
  return (
    <div className="flex flex-col items-end gap-2">
      <p
        dir="auto"
        className="max-w-[94%] rounded-2xl bg-primary px-4 py-3 text-sm leading-relaxed whitespace-pre-line text-primary-foreground [overflow-wrap:anywhere] sm:max-w-[88%]"
      >
        {message.content}
      </p>
      {failure ? (
        <div
          role="alert"
          className="flex max-w-[94%] flex-col items-start gap-2 rounded-2xl border border-danger/40 bg-danger-soft px-4 py-3 sm:max-w-[88%]"
        >
          <p className="flex gap-2 text-sm leading-relaxed text-ink">
            <AlertCircle className="mt-0.5 size-4 shrink-0 text-danger" aria-hidden="true" />
            {failure}
          </p>
          <Button size="sm" variant="secondary" onClick={onAskAgain} disabled={!onAskAgain}>
            <RotateCcw className="size-3.5" aria-hidden="true" />
            Try again
          </Button>
        </div>
      ) : null}
    </div>
  );
}

function SuggestedWordCard({ word }: { word: SuggestedWord }) {
  return (
    <li className="flex flex-col justify-between gap-2 rounded-xl border border-border bg-surface p-3">
      <div className="space-y-1">
        <div className="flex items-center justify-between gap-2">
          <EnText className="text-sm font-semibold text-ink">{word.term}</EnText>
          <AudioButton text={word.term} size="sm" variant="ghost" label="" />
        </div>
        <ArText as="p" className="text-xs text-ink-muted">
          {word.meaningAr}
        </ArText>
        <InteractiveText
          text={word.exampleEn}
          sourceType="ai_tutor"
          className="text-xs leading-relaxed text-ink-muted"
        />
      </div>
      <SaveWordButton
        className="w-full"
        word={{
          term: word.term,
          primaryMeaningAr: word.meaningAr,
          contextSentence: word.exampleEn,
          sourceType: "ai_tutor",
        }}
      />
    </li>
  );
}

export function Reply({ message }: { message: TutorMessage }) {
  const words = message.suggestedVocab ?? [];
  const sources = message.citations ?? [];
  return (
    <div className="flex flex-col items-start gap-2">
      <div className={REPLY_BUBBLE}>
        <TutorText text={message.content} />
        {sources.length > 0 ? (
          <EnText as="p" className="mt-3 border-t border-border/70 pt-2.5 text-xs text-ink-muted">
            Based on: {sources.join(" · ")}
          </EnText>
        ) : null}
      </div>
      {words.length > 0 ? (
        <ul aria-label="Words from this answer" className="grid w-full max-w-[94%] gap-2 sm:max-w-[88%] sm:grid-cols-2">
          {words.map((word) => (
            <SuggestedWordCard key={word.term} word={word} />
          ))}
        </ul>
      ) : null}
    </div>
  );
}

const STAGE_LABEL: Record<PendingReply["stage"], string> = {
  sending: "Sending your question…",
  reading: "Looking at your words and mistakes…",
  thinking: "Thinking…",
};

/** The newest lines of the model's thinking, without its Markdown. */
function latestThought(thought: string): string {
  const parts = thought.replaceAll("**", "").split(/\n\s*\n/).map((part) => part.trim());
  return parts.filter(Boolean).slice(-2).join("\n");
}

/** What the tutor does right now, then the reply while it is written. */
export function ReplyInProgress({ reply }: { reply: PendingReply }) {
  const thought = latestThought(reply.thought);
  return (
    <div className={REPLY_BUBBLE} data-testid="reply-in-progress">
      {reply.text ? (
        <TutorText text={reply.text} />
      ) : (
        <>
          <p role="status" className="flex items-center gap-2 text-sm text-ink-muted">
            <Loader2
              className="size-4 animate-spin text-primary motion-reduce:animate-none"
              aria-hidden="true"
            />
            {STAGE_LABEL[reply.stage]}
          </p>
          {thought ? (
            <EnText as="p" className="mt-2 line-clamp-5 border-l-2 border-border pl-3 text-xs leading-relaxed whitespace-pre-line text-ink-muted">
              {thought}
            </EnText>
          ) : null}
        </>
      )}
    </div>
  );
}
