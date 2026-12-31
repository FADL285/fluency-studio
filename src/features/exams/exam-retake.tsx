"use client";

import * as React from "react";
import Link from "next/link";
import { ArrowLeft, ArrowRight, Keyboard, Loader2, Mic, RotateCcw, Square } from "lucide-react";
import { AudioButton } from "@/components/interactive-text/audio-button";
import { InteractiveText } from "@/components/interactive-text/interactive-text";
import { ArText } from "@/components/layout/bidi-text";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { Textarea } from "@/components/ui/textarea";
import { courseRequest } from "@/features/courses/api";
import { MistakeList, SaidAnswer, SuggestedAnswer } from "@/features/exams/exam-question";
import { ExamLoadState, isExamGone } from "@/features/exams/load-state";
import { useRetake } from "@/features/exams/use-retake";
import { toBase64, useVoiceRecorder, type Recording } from "@/features/speaking/use-voice-recorder";
import { countFixed } from "@/lib/exams/compare";
import type { ExamQuestion, RetakeAnswer } from "@/lib/exams/schemas";
import type { ExamDto } from "@/lib/exams/types";
import { useExamQuery } from "@/lib/query/exam-queries";
import { stopSpeaking } from "@/lib/speech/device-voice";
import { cn } from "@/lib/utils";

const MAX_SECONDS = 120;

const PROBLEMS = {
  unsupported: "This browser can't record. Type your answer.",
  blocked: "The microphone is blocked. Allow it in the browser, or type your answer.",
  short: "That was too short. Tap once, answer, then tap again.",
};

/** The same questions again, one at a time, each compared with the answer from the exam. */
export function ExamRetake({ examId }: { examId: string }) {
  const { data: exam, error, refetch } = useExamQuery(examId);
  return (
    <div data-page-actions="true" className="mx-auto flex max-w-2xl flex-col gap-5">
      <Link
        href={`/exams/${examId}`}
        className="inline-flex min-h-11 w-fit max-w-full items-center gap-1 text-sm font-medium text-ink-muted hover:text-ink"
      >
        <ArrowLeft className="size-4 shrink-0" aria-hidden="true" />
        <span className="truncate">{exam?.title ?? "Back to the exam"}</span>
      </Link>
      {exam && !isExamGone(error) ? (
        <Retake exam={exam} />
      ) : (
        <ExamLoadState error={error} onRetry={() => void refetch()} />
      )}
    </div>
  );
}

function Retake({ exam }: { exam: ExamDto }) {
  const { answers, submitted, addAnswer, save, saveState } = useRetake(exam.id);
  const total = exam.questions.length;
  /** The first question without an answer, also after a refresh. */
  const [index, setIndex] = React.useState(() => {
    const open = exam.questions.findIndex((_, i) => !answers.some(({ question }) => question === i));
    return open === -1 ? total : open;
  });
  const answer = answers.find(({ question }) => question === index);

  const finish = () => {
    void save();
  };
  const next = () => {
    if (index + 1 < total) setIndex(index + 1);
    else finish();
  };

  if (submitted || index >= total) {
    return <Result exam={exam} answers={answers} saveState={saveState} onSave={() => void save()} />;
  }
  return (
    <>
      <div className="space-y-2">
        <h1 className="text-sm text-ink-muted">
          Question {index + 1} of {total}
        </h1>
        <Progress value={(answers.length / total) * 100} aria-label="Questions answered" />
      </div>
      <Question
        key={index}
        examId={exam.id}
        index={index}
        question={exam.questions[index]}
        answer={answer}
        isLast={index + 1 === total}
        onAnswer={addAnswer}
        onNext={next}
      />
      {answers.length > 0 && index + 1 < total ? (
        <Button variant="ghost" className="text-ink-muted" onClick={finish}>
          Finish here
        </Button>
      ) : null}
    </>
  );
}

type Said = { text: string } | { audioBase64: string; mimeType: string };

function Question({
  examId,
  index,
  question,
  answer,
  isLast,
  onAnswer,
  onNext,
}: {
  examId: string;
  index: number;
  question: ExamQuestion;
  answer?: RetakeAnswer;
  isLast: boolean;
  onAnswer: (answer: RetakeAnswer) => void;
  onNext: () => void;
}) {
  const [typing, setTyping] = React.useState(false);
  const [text, setText] = React.useState("");
  const [checking, setChecking] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  /** False when the AI could not check a typed answer. */
  const [checked, setChecked] = React.useState(true);
  const [again, setAgain] = React.useState(false);
  /** The learner may go on or leave while an answer is checked: a late one is dropped. */
  const openRef = React.useRef(true);
  React.useEffect(() => {
    openRef.current = true;
    return () => {
      openRef.current = false;
    };
  }, []);

  const check = async (prepare: () => Promise<Said> | Said) => {
    setChecking(true);
    setError(null);
    try {
      const reply = await courseRequest<{ result: RetakeAnswer; checked: boolean }>(`/api/exams/${examId}/answer`, {
        method: "POST",
        body: { question: index, ...(await prepare()) },
      });
      if (!openRef.current) return;
      setChecked(reply.checked);
      setAgain(false);
      onAnswer(reply.result);
    } catch (cause) {
      if (openRef.current) setError((cause as Error).message);
    } finally {
      if (openRef.current) setChecking(false);
    }
  };
  const checkRecording = ({ blob }: Recording) =>
    void check(async () => ({ audioBase64: await toBase64(blob), mimeType: blob.type }));
  const recorder = useVoiceRecorder(MAX_SECONDS, checkRecording);
  const { isRecording, problem, recording } = recorder;
  const showTyping = typing || problem === "unsupported" || problem === "blocked";

  const record = () => {
    // The microphone must hear the learner, not the device reading the question.
    stopSpeaking();
    setError(null);
    void recorder.start();
  };

  return (
    <Card className="space-y-4 p-4 sm:p-5">
      <div className="flex items-start justify-between gap-3">
        <InteractiveText
          text={question.question}
          sourceType="speaking"
          className="min-w-0 font-display text-xl font-bold leading-snug text-ink [&_p]:m-0"
        />
        <AudioButton
          text={question.question}
          size="sm"
          label=""
          ariaLabel="Listen to the question"
          className={cn("shrink-0", isRecording && "invisible")}
        />
      </div>

      {answer && !again ? (
        <>
          <Feedback question={question} answer={answer} checked={checked} />
          <div className="flex flex-wrap gap-2">
            <Button size="lg" className="flex-1 gap-2" onClick={onNext}>
              {isLast ? "See the result" : "Next question"}
              <ArrowRight className="size-4" aria-hidden="true" />
            </Button>
            <Button
              variant="outline"
              size="lg"
              className="gap-2"
              onClick={() => {
                recorder.discard();
                setText("");
                setAgain(true);
              }}
            >
              <RotateCcw className="size-4" aria-hidden="true" />
              Say it again
            </Button>
          </div>
        </>
      ) : (
        <div className="space-y-3">
          {problem || error ? (
            <p role="alert" className="rounded-xl bg-accent-soft px-3 py-2 text-sm text-accent-ink">
              {error ?? (problem ? PROBLEMS[problem] : null)}
            </p>
          ) : null}
          {showTyping ? (
            <form
              className="space-y-3"
              onSubmit={(event) => {
                event.preventDefault();
                void check(() => ({ text }));
              }}
            >
              <label className="sr-only" htmlFor="retake-answer">
                Your answer
              </label>
              <Textarea
                id="retake-answer"
                dir="ltr"
                rows={5}
                maxLength={5000}
                value={text}
                readOnly={checking}
                onChange={(event) => setText(event.target.value)}
                placeholder="Type your answer in English"
              />
              <Button type="submit" size="lg" className="w-full gap-2" disabled={checking || !text.trim()}>
                {checking ? <Loader2 className="size-4 animate-spin motion-reduce:animate-none" aria-hidden="true" /> : null}
                {checking ? "Checking…" : "Check my answer"}
              </Button>
            </form>
          ) : isRecording ? (
            <Button variant="danger" size="lg" className="w-full gap-2" onClick={recorder.stop}>
              <Square className="size-4" aria-hidden="true" />
              Stop ({recorder.seconds}s)
            </Button>
          ) : (
            <Button size="lg" className="w-full gap-2" disabled={checking} onClick={record}>
              {checking ? (
                <Loader2 className="size-4 animate-spin motion-reduce:animate-none" aria-hidden="true" />
              ) : (
                <Mic className="size-4" aria-hidden="true" />
              )}
              {checking ? "Listening to you…" : recording ? "Record again" : "Answer"}
            </Button>
          )}
          {recording && error && !checking && !isRecording ? (
            <Button variant="outline" className="w-full gap-2" onClick={() => checkRecording(recording)}>
              <RotateCcw className="size-4" aria-hidden="true" />
              Send the same recording again
            </Button>
          ) : null}
          {isRecording || checking ? null : (
            <Button
              variant="ghost"
              className="w-full gap-2 text-ink-muted"
              onClick={() => {
                recorder.discard();
                setError(null);
                setTyping(!showTyping);
              }}
            >
              {showTyping ? <Mic className="size-4" aria-hidden="true" /> : <Keyboard className="size-4" aria-hidden="true" />}
              {showTyping ? "Record instead" : "Type instead"}
            </Button>
          )}
        </div>
      )}
    </Card>
  );
}

function Feedback({ question, answer, checked }: { question: ExamQuestion; answer: RetakeAnswer; checked: boolean }) {
  return (
    <div role="status" className="space-y-4">
      <SaidAnswer label="You said" answer={answer.answer} />
      {answer.feedbackAr ? (
        <ArText as="p" className="text-sm leading-relaxed text-ink">
          {answer.feedbackAr}
        </ArText>
      ) : null}
      {checked ? null : (
        <p className="rounded-xl bg-accent-soft px-3 py-2 text-sm text-accent-ink">
          The AI couldn&apos;t check this answer. Compare it with the suggested one yourself.
        </p>
      )}
      {question.mistakes.length > 0 ? (
        <section className="space-y-2">
          <h2 className="text-sm font-semibold text-ink">Your old mistakes</h2>
          <MistakeList mistakes={question.mistakes} statuses={answer.oldMistakes} />
        </section>
      ) : null}
      {answer.newMistakes.length > 0 ? (
        <section className="space-y-2">
          <h2 className="text-sm font-semibold text-ink">New to fix</h2>
          <MistakeList mistakes={answer.newMistakes} />
        </section>
      ) : null}
      <SuggestedAnswer question={question} />
    </div>
  );
}

function Result({
  exam,
  answers,
  saveState,
  onSave,
}: {
  exam: ExamDto;
  answers: RetakeAnswer[];
  saveState: ReturnType<typeof useRetake>["saveState"];
  onSave: () => void;
}) {
  const asked = answers.flatMap(({ oldMistakes }) => oldMistakes);
  const fixed = countFixed(answers);
  const repeated = asked.filter((status) => status === "repeated").length;
  const added = answers.reduce((sum, { newMistakes }) => sum + newMistakes.length, 0);
  const headingRef = React.useRef<HTMLHeadingElement>(null);
  // The button that was pressed is gone, so a screen reader continues from the result.
  React.useEffect(() => headingRef.current?.focus({ preventScroll: true }), []);

  return (
    <Card className="space-y-4 p-5 text-center sm:p-6">
      <h1 ref={headingRef} tabIndex={-1} className="font-display text-2xl font-bold text-ink focus-visible:outline-none">
        {asked.length > 0 ? `${fixed} of ${asked.length} old mistakes fixed` : "You took it again"}
      </h1>
      <p className="text-sm text-ink-muted">
        {answers.length} of {exam.questions.length} questions answered
        {repeated > 0 ? ` · ${repeated} old ${repeated === 1 ? "mistake" : "mistakes"} again` : ""}
        {added > 0 ? ` · ${added} new to fix` : ""}
      </p>
      {saveState === "failed" || saveState === "answering" ? (
        <div role="alert" className="space-y-2 rounded-xl bg-accent-soft px-3 py-3 text-sm text-accent-ink">
          <p>This retake isn&apos;t saved yet.</p>
          <Button variant="outline" onClick={onSave}>
            Save it
          </Button>
        </div>
      ) : (
        <p role="status" className="text-sm text-ink-muted">
          {saveState === "saving" ? "Saving…" : "Saved. It counts toward today's goal."}
        </p>
      )}
      <Link href={`/exams/${exam.id}`} className={cn(buttonVariants({ variant: "primary", size: "lg" }), "w-full")}>
        Compare with the exam
      </Link>
    </Card>
  );
}
