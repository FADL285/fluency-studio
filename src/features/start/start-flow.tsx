"use client";

import * as React from "react";
import Link from "next/link";
import { ArrowLeft, ArrowRight, X } from "lucide-react";
import { ArText, EnText } from "@/components/layout/bidi-text";
import { Button, buttonVariants } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { useCloseOnBack } from "@/components/ui/use-close-on-back";
import { LevelResult } from "@/features/start/level-result";
import { LEVEL_AR, ScreenTitle } from "@/features/start/screen-parts";
import { CEFR_LEVELS } from "@/lib/levels";
import { levelCheckStep, type LevelQuestion } from "@/lib/start/level-check";
import type { CefrLevel } from "@/lib/types/domain";
import { cn } from "@/lib/utils";

type Screen = { kind: "intro" | "check" | "pick" } | { kind: "result"; level: CefrLevel };

/** Finds or asks the learner's level, then says which lesson to start with. Full screen on a phone. */
export function StartFlow() {
  const [screen, setScreen] = React.useState<Screen>({ kind: "intro" });
  const [answers, setAnswers] = React.useState<boolean[]>([]);
  const step = levelCheckStep(answers);

  const back = () => {
    if (screen.kind === "check" && answers.length > 0) setAnswers(answers.slice(0, -1));
    else setScreen({ kind: "intro" });
  };
  // The phone's Back goes one screen back, and leaves only from the first screen and the result.
  const canGoBack = screen.kind === "check" || screen.kind === "pick";
  useCloseOnBack(canGoBack, back);

  const startCheck = () => {
    setAnswers([]);
    setScreen({ kind: "check" });
  };
  const answer = (isRight: boolean) => {
    const next = [...answers, isRight];
    const after = levelCheckStep(next);
    setAnswers(next);
    if (after.kind === "result") setScreen({ kind: "result", level: after.level });
  };

  return (
    <div data-focus-mode="true" className="mx-auto flex max-w-xl flex-col gap-5">
      <div className="flex min-h-11 items-center gap-2 focus-mode:pt-[calc(0.5rem+env(safe-area-inset-top,0px))]">
        {canGoBack ? (
          <Button variant="ghost" size="icon" aria-label="Back" onClick={back}>
            <ArrowLeft className="size-5" aria-hidden="true" />
          </Button>
        ) : null}
        <div className="flex-1">
          {screen.kind === "check" && step.kind === "question" ? (
            <Progress
              value={CEFR_LEVELS.indexOf(step.question.level) + 1}
              max={CEFR_LEVELS.length + 1}
              label="Level check progress"
            />
          ) : null}
        </div>
        <Link href="/" replace aria-label="Close" className={buttonVariants({ variant: "ghost", size: "icon" })}>
          <X className="size-5" aria-hidden="true" />
        </Link>
      </div>

      {screen.kind === "intro" ? (
        <Intro
          onCheck={startCheck}
          onPick={() => setScreen({ kind: "pick" })}
          onBeginner={() => setScreen({ kind: "result", level: "A1" })}
        />
      ) : null}
      {screen.kind === "pick" ? <PickLevel onPick={(level) => setScreen({ kind: "result", level })} /> : null}
      {screen.kind === "check" && step.kind === "question" ? (
        <Question key={step.question.id} question={step.question} number={step.number} onAnswer={answer} />
      ) : null}
      {screen.kind === "result" ? (
        <LevelResult level={screen.level} onChange={() => setScreen({ kind: "pick" })} />
      ) : null}
    </div>
  );
}

const CHOICE =
  "flex min-h-16 w-full cursor-pointer items-center gap-3 rounded-2xl border px-4 py-3 text-left transition-colors";
const PLAIN = "border-border bg-surface text-ink hover:bg-surface-muted";

function Intro({ onCheck, onPick, onBeginner }: { onCheck: () => void; onPick: () => void; onBeginner: () => void }) {
  const choices = [
    { title: "Find my level", ar: "حوالي 3 دقايق من غير وقت محدد. عادي لو مش عارف الإجابة", onClick: onCheck, isMain: true },
    { title: "I know my level", ar: "اختاره بنفسك من A1 لـ C2", onClick: onPick, isMain: false },
    { title: "I'm a beginner", ar: "نبدأ من الأول خالص", onClick: onBeginner, isMain: false },
  ];
  return (
    <>
      <div className="space-y-2">
        <ScreenTitle takesFocus={false}>What&apos;s your English level?</ScreenTitle>
        <ArText as="p" className="text-base leading-relaxed text-ink-muted">
          عشان نقولك تبدأ منين، ونجيبلك دروس على قدك. تقدر تغيّره في أي وقت.
        </ArText>
      </div>
      <ul className="flex flex-col gap-3">
        {choices.map(({ title, ar, onClick, isMain }) => (
          <li key={title}>
            <button
              type="button"
              onClick={onClick}
              className={cn(
                CHOICE,
                isMain ? "border-primary bg-primary text-primary-foreground hover:bg-primary-hover" : PLAIN,
              )}
            >
              <span className="min-w-0 flex-1">
                <span className="block font-semibold">{title}</span>
                <ArText className={cn("block text-left text-sm", isMain ? "opacity-90" : "text-ink-muted")}>{ar}</ArText>
              </span>
              <ArrowRight className="size-4 shrink-0" aria-hidden="true" />
            </button>
          </li>
        ))}
      </ul>
    </>
  );
}

function PickLevel({ onPick }: { onPick: (level: CefrLevel) => void }) {
  return (
    <>
      <ScreenTitle>Pick your level</ScreenTitle>
      <ul className="flex flex-col gap-2">
        {CEFR_LEVELS.map((level) => (
          <li key={level}>
            <button type="button" onClick={() => onPick(level)} className={cn(CHOICE, PLAIN)}>
              <span className="w-10 shrink-0 font-display text-xl font-bold text-primary">{level}</span>
              <ArText className="min-w-0 flex-1 text-sm">{LEVEL_AR[level]}</ArText>
            </button>
          </li>
        ))}
      </ul>
    </>
  );
}

function Question({
  question,
  number,
  onAnswer,
}: {
  question: LevelQuestion;
  number: number;
  onAnswer: (isRight: boolean) => void;
}) {
  const [before, after] = question.prompt.split("___");
  return (
    <>
      <div className="space-y-3">
        <p className="text-sm font-medium text-ink-muted">Question {number}</p>
        {question.text ? (
          <EnText as="p" className="rounded-2xl border border-border bg-surface p-4 text-lg leading-relaxed text-ink">
            {question.text}
          </EnText>
        ) : null}
        <ScreenTitle>
          {before}
          {after !== undefined ? (
            <>
              <span aria-hidden="true">____</span>
              <span className="sr-only">blank</span>
              {after}
            </>
          ) : null}
        </ScreenTitle>
      </div>
      <div className="flex flex-col gap-2">
        {question.options.map((option) => (
          <button
            key={option}
            type="button"
            onClick={() => onAnswer(option === question.answer)}
            className="min-h-14 w-full cursor-pointer rounded-2xl border border-border bg-surface px-4 py-3 text-left text-base font-semibold text-ink transition-colors hover:bg-surface-muted active:border-primary active:bg-primary-soft"
          >
            {option}
          </button>
        ))}
        <Button variant="ghost" size="lg" onClick={() => onAnswer(false)}>
          I don&apos;t know
        </Button>
      </div>
    </>
  );
}
