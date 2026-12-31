import { Check, Minus, RotateCcw } from "lucide-react";
import { AudioButton } from "@/components/interactive-text/audio-button";
import { InteractiveText } from "@/components/interactive-text/interactive-text";
import { ArText, EnText } from "@/components/layout/bidi-text";
import { Disclosure } from "@/components/ui/disclosure";
import type { ExamMistake, ExamQuestion, OldMistakeStatus, RetakeAnswer } from "@/lib/exams/schemas";

const STATUS = {
  fixed: { label: "Fixed", Icon: Check, className: "text-success" },
  repeated: { label: "Again", Icon: RotateCcw, className: "text-danger" },
  not_used: { label: "Didn't come up", Icon: Minus, className: "text-ink-muted" },
} as const;

export function MistakeList({ mistakes, statuses }: { mistakes: ExamMistake[]; statuses?: OldMistakeStatus[] }) {
  return (
    <ul className="space-y-3">
      {mistakes.map((mistake, i) => {
        const status = statuses?.[i] ? STATUS[statuses[i]] : null;
        return (
          <li key={`${i}-${mistake.userSentence}`} className="space-y-1 rounded-xl bg-surface-muted px-3 py-2.5">
            {status ? (
              <span className={`flex items-center gap-1 text-xs font-semibold ${status.className}`}>
                <status.Icon className="size-3.5" aria-hidden="true" />
                {status.label}
              </span>
            ) : null}
            <EnText as="p" className="text-sm text-ink-muted line-through decoration-danger/60">
              {mistake.userSentence}
            </EnText>
            <InteractiveText
              text={mistake.correctedSentence}
              sourceType="speaking"
              className="text-sm font-semibold text-ink [&_p]:m-0"
            />
            <ArText as="p" className="text-sm text-ink-muted">
              {mistake.explanationAr}
            </ArText>
          </li>
        );
      })}
    </ul>
  );
}

/** The better answer, to read and hear, and why it is better. */
export function SuggestedAnswer({ question }: { question: ExamQuestion }) {
  if (!question.suggestedAnswer && !question.explanationAr) return null;
  return (
    <div className="space-y-2 rounded-xl border border-primary/25 bg-primary-soft/40 px-3 py-3">
      {question.suggestedAnswer ? (
        <>
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-primary">Suggested answer</span>
            <AudioButton
              text={question.suggestedAnswer}
              size="sm"
              variant="ghost"
              label=""
              ariaLabel="Listen to the suggested answer"
              className="shrink-0"
            />
          </div>
          <InteractiveText
            text={question.suggestedAnswer}
            sourceType="speaking"
            className="text-base leading-relaxed text-ink [&_p]:m-0"
          />
        </>
      ) : null}
      {question.explanationAr ? (
        <ArText as="p" className="whitespace-pre-line text-sm text-ink">
          {question.explanationAr}
        </ArText>
      ) : null}
    </div>
  );
}

export function SaidAnswer({ label, answer }: { label: string; answer: string }) {
  return (
    <div className="space-y-1">
      <span className="text-xs font-semibold text-ink-muted">{label}</span>
      <InteractiveText text={answer} sourceType="speaking" className="text-sm leading-relaxed text-ink [&_p]:m-0" />
    </div>
  );
}

/** One question: what the learner said, the better answer and the mistakes. */
export function ExamQuestionCard({
  number,
  question,
  retake,
}: {
  number: number;
  question: ExamQuestion;
  /** The answer of the last retake, if there was one. */
  retake?: RetakeAnswer;
}) {
  const { mistakes } = question;
  return (
    <li className="space-y-4 rounded-2xl border border-border bg-surface p-4 sm:p-5">
      <div className="space-y-1">
        <span className="text-xs font-semibold text-primary">Question {number}</span>
        <InteractiveText
          text={question.question}
          sourceType="speaking"
          className="font-display text-lg font-bold leading-snug text-ink [&_p]:m-0"
        />
      </div>
      {question.answer ? <SaidAnswer label="You said" answer={question.answer} /> : null}
      {retake ? <SaidAnswer label="In your last retake" answer={retake.answer} /> : null}
      <SuggestedAnswer question={question} />
      {mistakes.length > 0 ? (
        <Disclosure title={`${mistakes.length} ${mistakes.length === 1 ? "mistake" : "mistakes"}`}>
          <MistakeList mistakes={mistakes} statuses={retake?.oldMistakes} />
        </Disclosure>
      ) : null}
    </li>
  );
}
