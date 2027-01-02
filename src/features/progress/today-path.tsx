import Link from "next/link";
import { ArrowRight, CheckCircle2, Layers, ListChecks, Mic, NotebookPen } from "lucide-react";
import type { NextStep, TodayStep } from "@/lib/daily-plan/next-step";
import type { DailyPlanSummary } from "@/lib/types/domain";
import { cn } from "@/lib/utils";

type Path = Extract<NextStep, { kind: "path" }>;
type Lesson = NonNullable<NonNullable<DailyPlanSummary["courseHome"]>["continueLesson"]>;

/** Today in order: the lesson, its cards, a finished lesson's quiz, then talking with its words. One step stands out. */
export function TodayPath({
  path,
  lesson,
  pathLesson = null,
}: {
  path: Path;
  lesson: Lesson | null;
  /** What to study next for a learner without a course of their own. */
  pathLesson?: DailyPlanSummary["pathLesson"];
}) {
  const { review, quiz, speak, next } = path;
  const lessonIsEmpty = lesson?.itemCount === 0;
  return (
    <div className="flex flex-col gap-4">
      {next === null ? (
        <h2 className="flex items-center gap-2 font-display text-xl font-bold text-ink sm:text-2xl">
          <CheckCircle2 className="size-6 text-success" aria-hidden="true" />
          Done for today
        </h2>
      ) : null}

      {lesson ? (
        <Link href={`/lessons/${lesson.lessonId}`} className="group min-w-0 space-y-0.5">
          <span className="flex items-center gap-1.5 text-xs font-medium text-ink-muted">
            <NotebookPen className="size-3.5 shrink-0 text-primary" aria-hidden="true" />
            <span className="truncate">{lesson.courseTitle}</span>
          </span>
          <span
            className={cn(
              "block font-display font-bold text-ink underline-offset-4 group-hover:underline",
              next === null ? "text-base" : "text-xl sm:text-2xl",
            )}
          >
            {lesson.lessonTitle}
          </span>
          {lessonIsEmpty ? (
            <span className="block text-sm text-ink-muted">Add this lesson&apos;s words and grammar</span>
          ) : null}
        </Link>
      ) : null}

      {!lesson && pathLesson ? (
        <Link href={`/learn/${pathLesson.unitId}`} className="group min-w-0 space-y-0.5">
          <span className="flex items-center gap-1.5 text-xs font-medium text-ink-muted">
            <NotebookPen className="size-3.5 shrink-0 text-primary" aria-hidden="true" />
            Next lesson · {pathLesson.cefrLevel}
          </span>
          <span
            className={cn(
              "block font-display font-bold text-ink underline-offset-4 group-hover:underline",
              next === null ? "text-base" : "text-xl sm:text-2xl",
            )}
          >
            {pathLesson.title}
          </span>
        </Link>
      ) : null}

      <ol className="flex flex-col gap-2">
        <PathStep
          step="review"
          next={next}
          done={review.done}
          href="/vault"
          icon={Layers}
          title={
            review.due === 0
              ? "Review your cards"
              : `Review ${review.due} ${review.due === 1 ? "card" : "cards"}`
          }
          detail={
            review.done
              ? review.due > 0
                ? "Done. These are ready for a quick second look."
                : "Done"
              : `About ${review.minutes} ${review.minutes === 1 ? "minute" : "minutes"}`
          }
        />
        {quiz ? (
          <PathStep
            step="quiz"
            next={next}
            done={quiz.done}
            href={quiz.done ? `/lessons/${quiz.lessonId}` : `/lessons/${quiz.lessonId}/quiz`}
            icon={ListChecks}
            title={`Quiz: ${quiz.lessonTitle}`}
            detail={quiz.done ? "Done" : "You've met all its words. About 2 minutes"}
          />
        ) : null}
        <PathStep
          step="speak"
          next={next}
          done={speak.done}
          href="/speak"
          icon={Mic}
          title={
            speak.goal === 1
              ? "Speak for a few minutes"
              : speak.sayAgain
                ? "Say it again, better"
                : "Speak with the lesson's words"
          }
          detail={
            speak.done
              ? "Done"
              : speak.sayAgain
                ? "1 of 2 done. Now the same topic with your corrections"
                : speak.talks === 1
                  ? "1 of 2 done. Now a conversation about the lesson"
                : speak.goal === 2
                  ? "Talk twice: the second time with your corrections"
                  : "Talk to the coach and get corrected"
          }
        />
      </ol>
    </div>
  );
}

function PathStep({
  step,
  next,
  done,
  href,
  icon: Icon,
  title,
  detail,
}: {
  step: TodayStep;
  next: TodayStep | null;
  done: boolean;
  href: string;
  icon: typeof Mic;
  title: string;
  detail: string;
}) {
  const isNext = step === next;
  const StepIcon = done ? CheckCircle2 : Icon;
  return (
    <li>
      <Link
        href={href}
        aria-current={isNext ? "step" : undefined}
        className={cn(
          "flex min-h-14 items-center gap-3 rounded-xl px-4 py-2.5 transition-colors",
          isNext
            ? "bg-primary text-primary-foreground shadow-xs hover:bg-primary-hover"
            : "border border-border bg-surface text-ink hover:bg-surface-muted",
        )}
      >
        <StepIcon className={cn("size-5 shrink-0", done && !isNext && "text-success")} aria-hidden="true" />
        <span className="min-w-0 flex-1">
          <span className="block text-sm font-semibold">{title}</span>
          <span className={cn("block text-xs", isNext ? "opacity-90" : "text-ink-muted")}>{detail}</span>
        </span>
        <ArrowRight className="size-4 shrink-0" aria-hidden="true" />
      </Link>
    </li>
  );
}
