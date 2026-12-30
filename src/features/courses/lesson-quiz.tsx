"use client";

import * as React from "react";
import Link from "next/link";
import { ArrowLeft, CheckCircle2, RotateCw, XCircle } from "lucide-react";
import { AudioButton } from "@/components/interactive-text/audio-button";
import { ArText, EnText } from "@/components/layout/bidi-text";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Progress } from "@/components/ui/progress";
import { courseRequest, isNotFound } from "@/features/courses/api";
import { useLessonQuiz } from "@/features/courses/use-lesson-quiz";
import { isNearMiss, isRightAnswer, type QuizQuestion } from "@/lib/courses/quiz";
import type { LessonDetailDto } from "@/lib/courses/types";
import { cn } from "@/lib/utils";

/** The short quiz at the end of a lesson. */
export function LessonQuiz({ lessonId }: { lessonId: string }) {
  const [detail, setDetail] = React.useState<LessonDetailDto | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [attempt, setAttempt] = React.useState(0);

  React.useEffect(() => {
    let active = true;
    courseRequest<LessonDetailDto>(`/api/lessons/${lessonId}`)
      .then((data) => {
        if (active) setDetail(data);
      })
      .catch((cause: unknown) => {
        if (active) setError(isNotFound(cause) ? "This lesson doesn't exist anymore." : (cause as Error).message);
      });
    return () => {
      active = false;
    };
  }, [lessonId, attempt]);

  return (
    <div className="mx-auto flex max-w-2xl flex-col gap-5">
      <header className="flex flex-col gap-2">
        <Link
          href={`/lessons/${lessonId}`}
          className="inline-flex min-h-11 w-fit items-center gap-1 text-sm font-medium text-ink-muted hover:text-ink"
        >
          <ArrowLeft className="size-4 shrink-0" aria-hidden="true" />
          {detail?.lesson.title ?? "Back to lesson"}
        </Link>
        <h1 className="font-display text-2xl font-bold tracking-tight text-ink sm:text-3xl">Lesson quiz</h1>
      </header>
      {detail ? (
        <Quiz detail={detail} />
      ) : error ? (
        <Card className="flex flex-col items-center gap-3 p-6 text-center">
          <p className="text-sm text-ink-muted">{error}</p>
          <Button
            variant="outline"
            onClick={() => {
              setError(null);
              setAttempt((count) => count + 1);
            }}
          >
            Try again
          </Button>
        </Card>
      ) : (
        <div className="h-72 w-full rounded-2xl bg-surface-muted motion-safe:animate-pulse" />
      )}
    </div>
  );
}

function Quiz({ detail }: { detail: LessonDetailDto }) {
  const quiz = useLessonQuiz(detail);
  const { question, verdict } = quiz;

  if (quiz.total === 0) {
    return (
      <Card className="flex flex-col items-center gap-3 p-6 text-center">
        <ArText as="p" className="text-center text-sm text-ink-muted">
          الدرس ده لسه كلماته قليلة على quiz. ضيف 3 كلمات أو أكتر بمعناهم، وارجع تاني.
        </ArText>
        <Link href={`/lessons/${detail.lesson.id}`} className={buttonVariants({ variant: "outline" })}>
          Open the lesson
        </Link>
      </Card>
    );
  }
  if (!question) return <QuizResult quiz={quiz} lessonId={detail.lesson.id} />;

  return (
    <div className="flex flex-col gap-4">
      <div className="space-y-1.5">
        <p className="text-xs font-medium text-ink-muted">
          {quiz.doneCount} / {quiz.total} done
        </p>
        <Progress value={quiz.doneCount} max={quiz.total} label="Quiz progress" />
      </div>
      <Card className="flex flex-col gap-5 p-5 sm:p-7">
        {quiz.isRetry && !verdict ? (
          <Badge variant="accent" className="w-fit">
            One more try
          </Badge>
        ) : null}
        <Question
          key={quiz.turn}
          question={question}
          answered={verdict !== null}
          onAnswer={quiz.answer}
        />
        {verdict ? <Feedback question={question} isRight={verdict === "right"} onNext={quiz.next} /> : null}
      </Card>
    </div>
  );
}

interface QuestionProps<Q extends QuizQuestion = QuizQuestion> {
  question: Q;
  answered: boolean;
  onAnswer: (isRight: boolean) => void;
}

function Question({ question, ...props }: QuestionProps) {
  switch (question.kind) {
    case "choose":
      return <ChooseQuestion question={question} {...props} />;
    case "type":
      return <TypeQuestion question={question} {...props} />;
    case "order":
      return <OrderQuestion question={question} {...props} />;
  }
}

/**
 * What is asked. It gets the focus when the question appears, so a screen reader reads it, unless
 * the learner should type at once.
 */
function Prompt({ task, id, children }: { task: string; id?: string; children: React.ReactNode }) {
  const ref = React.useRef<HTMLDivElement>(null);
  const takesFocus = id === undefined;
  React.useEffect(() => {
    if (takesFocus) ref.current?.focus({ preventScroll: true });
  }, [takesFocus]);
  return (
    <div ref={ref} id={id} tabIndex={-1} role="group" aria-label={task} className="flex flex-col gap-3 outline-none">
      <p className="text-xs font-semibold uppercase tracking-wider text-ink-muted">{task}</p>
      {children}
    </div>
  );
}

function Sentence({ text }: { text: string }) {
  return (
    <EnText as="p" className="text-lg leading-relaxed text-ink">
      {text}
    </EnText>
  );
}

function Meaning({ text }: { text: string }) {
  return (
    <ArText as="p" className="text-xl font-bold text-ink">
      {text}
    </ArText>
  );
}

function ChooseQuestion({ question, answered, onAnswer }: QuestionProps<Extract<QuizQuestion, { kind: "choose" }>>) {
  const [picked, setPicked] = React.useState<string | null>(null);
  const { rule, meaningAr, prompt, options, answer } = question;
  return (
    <>
      <Prompt task={prompt ? "Complete the sentence" : "Pick the word"}>
        {rule ? <EnText className="text-sm font-semibold text-primary">{rule}</EnText> : null}
        {meaningAr ? <Meaning text={meaningAr} /> : null}
        {prompt ? <Sentence text={prompt} /> : null}
      </Prompt>
      <div className="grid gap-2 sm:grid-cols-2">
        {options.map((option) => (
          <button
            key={option}
            type="button"
            disabled={answered}
            onClick={() => {
              setPicked(option);
              onAnswer(option === answer);
            }}
            className={cn(
              "min-h-12 cursor-pointer rounded-xl border px-4 py-2.5 text-left text-base font-semibold transition-colors",
              "disabled:cursor-default",
              answered && option === answer
                ? "border-success/50 bg-success-soft text-success"
                : answered && option === picked
                  ? "border-danger/50 bg-danger-soft text-danger"
                  : "border-border bg-surface text-ink enabled:hover:bg-surface-muted",
            )}
          >
            <EnText>{option}</EnText>
          </button>
        ))}
      </div>
    </>
  );
}

function TypeQuestion({ question, answered, onAnswer }: QuestionProps<Extract<QuizQuestion, { kind: "type" }>>) {
  const [text, setText] = React.useState("");
  const [isClose, setIsClose] = React.useState(false);
  const promptId = React.useId();
  const input = React.useRef<HTMLInputElement>(null);
  React.useEffect(() => {
    input.current?.focus({ preventScroll: true });
  }, []);
  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    if (!text.trim() || answered) return;
    // A typing slip is not a forgotten word: say so once and let the learner fix it.
    if (!isClose && isNearMiss(text, question.answer)) setIsClose(true);
    else onAnswer(isRightAnswer(text, question.answer));
  };
  return (
    <form onSubmit={submit} className="flex flex-col gap-4">
      <Prompt task="Write it in English" id={promptId}>
        <Meaning text={question.meaningAr} />
        {question.prompt ? <Sentence text={question.prompt} /> : null}
        <EnText as="p" className="font-mono text-base tracking-wide text-primary" aria-hidden="true">
          {question.hint}
        </EnText>
      </Prompt>
      <Input
        ref={input}
        aria-label="Your answer"
        aria-describedby={promptId}
        value={text}
        onChange={(event) => setText(event.target.value)}
        readOnly={answered}
        autoCapitalize="none"
        autoComplete="off"
        autoCorrect="off"
        spellCheck={false}
        dir="ltr"
        className="min-h-12 text-base"
      />
      <p role="status" className={cn("text-sm font-medium text-accent-ink", !isClose && "sr-only")}>
        {isClose && !answered ? "Almost. Check the spelling." : ""}
      </p>
      {!answered ? (
        <div className="flex flex-wrap gap-2">
          <Button type="submit" size="lg" disabled={!text.trim()} className="flex-1">
            Check
          </Button>
          <Button type="button" size="lg" variant="ghost" onClick={() => onAnswer(false)}>
            I don&apos;t know
          </Button>
        </div>
      ) : null}
    </form>
  );
}

function OrderQuestion({ question, answered, onAnswer }: QuestionProps<Extract<QuizQuestion, { kind: "order" }>>) {
  const { tiles, answer, rule } = question;
  const [placed, setPlaced] = React.useState<number[]>([]);
  const isFull = placed.length === tiles.length;
  const tileClass =
    "min-h-11 cursor-pointer rounded-xl border border-border-strong bg-surface px-3.5 py-2 text-base font-medium text-ink transition-colors enabled:hover:bg-surface-muted disabled:cursor-default";
  return (
    <>
      <Prompt task="Put the words in order">
        <EnText className="text-sm font-semibold text-primary">{rule}</EnText>
      </Prompt>
      <div
        dir="ltr"
        role="group"
        aria-label="Your sentence"
        className="flex min-h-16 flex-wrap items-center gap-2 rounded-2xl border border-dashed border-border-strong bg-surface-muted/50 p-3"
      >
        {placed.map((tile) => (
          <button
            key={tile}
            type="button"
            disabled={answered}
            aria-label={`Take back ${tiles[tile]}`}
            onClick={() => setPlaced((order) => order.filter((other) => other !== tile))}
            className={tileClass}
          >
            {tiles[tile]}
          </button>
        ))}
      </div>
      {!answered ? (
        <>
          <div dir="ltr" className="flex min-h-11 flex-wrap gap-2">
            {tiles.map((word, tile) =>
              placed.includes(tile) ? null : (
                <button
                  key={tile}
                  type="button"
                  onClick={() => setPlaced((order) => [...order, tile])}
                  className={tileClass}
                >
                  {word}
                </button>
              ),
            )}
          </div>
          <Button
            size="lg"
            disabled={!isFull}
            onClick={() => onAnswer(isRightAnswer(placed.map((tile) => tiles[tile]).join(" "), answer))}
          >
            Check
          </Button>
        </>
      ) : null}
    </>
  );
}

function Feedback({ question, isRight, onNext }: { question: QuizQuestion; isRight: boolean; onNext: () => void }) {
  const next = React.useRef<HTMLButtonElement>(null);
  React.useEffect(() => {
    next.current?.focus();
  }, []);
  const sentence = question.kind === "order" ? null : question.sentence;
  const Icon = isRight ? CheckCircle2 : XCircle;
  return (
    <div className="flex flex-col gap-4">
      <div
        role="status"
        className={cn(
          "flex items-start justify-between gap-3 rounded-2xl border p-4",
          isRight ? "border-success/35 bg-success-soft/60" : "border-danger/35 bg-danger-soft/60",
        )}
      >
        <div className="min-w-0 space-y-1.5">
          <p className={cn("flex items-center gap-1.5 text-sm font-semibold", isRight ? "text-success" : "text-danger")}>
            <Icon className="size-4 shrink-0" aria-hidden="true" />
            {isRight ? "Right" : "Not quite. It comes back in a moment."}
          </p>
          <EnText as="p" className="text-lg font-bold text-ink">
            {question.answer}
          </EnText>
          {sentence ? (
            <EnText as="p" className="text-sm text-ink-muted">
              {sentence}
            </EnText>
          ) : null}
        </div>
        <AudioButton
          text={sentence ?? question.answer}
          accent="US"
          label=""
          ariaLabel="Play the answer"
          size="sm"
          variant="ghost"
        />
      </div>
      <Button ref={next} size="lg" onClick={onNext}>
        Continue
      </Button>
    </div>
  );
}

function QuizResult({ quiz, lessonId }: { quiz: ReturnType<typeof useLessonQuiz>; lessonId: string }) {
  const { total, missed, saveError } = quiz;
  const heading = React.useRef<HTMLHeadingElement>(null);
  React.useEffect(() => {
    heading.current?.focus();
  }, []);
  return (
    <Card className="flex flex-col gap-5 p-5 sm:p-7">
      <div className="space-y-2 text-center">
        <h2 ref={heading} tabIndex={-1} className="font-display text-2xl font-bold text-ink outline-none">
          {total - missed.length} of {total} right the first time
        </h2>
        <ArText as="p" className="text-center text-base text-ink-muted">
          {missed.length === 0
            ? "ممتاز! الدرس ده ثابت معاك. جه وقت تتكلم بيه."
            : "اللي غلطت فيه هيرجعلك في الـ Review أسرع. جه وقت تتكلم بكلمات الدرس."}
        </ArText>
      </div>
      {missed.length > 0 ? (
        <ul aria-label="To practice again" className="divide-y divide-border rounded-2xl border border-border">
          {missed.map((question) => (
            <li key={question.item.itemId} className="flex items-center justify-between gap-3 px-4 py-2.5">
              <div className="min-w-0">
                <EnText as="p" className="font-semibold text-ink">
                  {question.answer}
                </EnText>
                {question.item.itemType === "vocab" && question.kind !== "order" && question.meaningAr ? (
                  <ArText as="p" className="text-left text-sm text-ink-muted">
                    {question.meaningAr}
                  </ArText>
                ) : (
                  <EnText as="p" className="text-sm text-ink-muted">
                    {question.kind === "type" ? null : question.rule}
                  </EnText>
                )}
              </div>
              <AudioButton text={question.answer} accent="US" label="" size="sm" variant="ghost" />
            </li>
          ))}
        </ul>
      ) : null}
      {saveError ? (
        <div role="alert" className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-danger/30 bg-danger-soft/60 p-3 text-sm text-danger">
          <span>A quiz result wasn&apos;t saved. {saveError}</span>
          <Button variant="outline" size="sm" onClick={quiz.retrySave}>
            Try again
          </Button>
        </div>
      ) : null}
      <div className="flex flex-col gap-2 sm:flex-row sm:justify-center">
        <Link href="/" className={buttonVariants({ variant: "primary" })}>
          Next step on Today
        </Link>
        <Link href={`/lessons/${lessonId}`} className={buttonVariants({ variant: "outline" })}>
          Back to lesson
        </Link>
        <Button variant="ghost" onClick={quiz.restart} className="gap-2">
          <RotateCw className="size-4" aria-hidden="true" />
          Another quiz
        </Button>
      </div>
    </Card>
  );
}
