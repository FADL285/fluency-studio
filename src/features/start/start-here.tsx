import Link from "next/link";
import { ArrowRight, CheckCircle2 } from "lucide-react";
import { ArText } from "@/components/layout/bidi-text";
import type { CefrLevel, DailyPlanSummary } from "@/lib/types/domain";
import { cn } from "@/lib/utils";

interface StartHereProps {
  level: CefrLevel | null;
  /** Words saved and waiting for their first review. */
  dueCards: number;
  pathLesson: DailyPlanSummary["pathLesson"];
  courseHome: DailyPlanSummary["courseHome"];
  onAddWord: () => void;
}

const QUIET_LINK =
  "inline-flex min-h-11 cursor-pointer items-center text-sm font-semibold text-primary hover:underline";

/** Today until the first review: three steps, with one to do now. */
export function StartHere({ level, dueCards, pathLesson, courseHome, onAddWord }: StartHereProps) {
  const hasWords = dueCards > 0;
  const courseLesson = courseHome?.continueLesson;
  // A learner with a course starts from its lesson, whatever their level is.
  const needsLevel = !level && !courseLesson && !hasWords;
  const lesson = courseLesson
    ? { href: `/lessons/${courseLesson.lessonId}`, title: `Add words to ${courseLesson.lessonTitle}` }
    : pathLesson
      ? { href: `/learn/${pathLesson.unitId}`, title: `Lesson: ${pathLesson.title}` }
      : { href: "/learn?tab=path", title: "Do your first lesson" };

  return (
    <div className="flex flex-col gap-4">
      <h2 className="font-display text-xl font-bold text-ink sm:text-2xl">Start here</h2>
      <ol className="flex flex-col gap-2">
        <Step
          number={1}
          state={level ? "done" : needsLevel ? "now" : "open"}
          href="/start"
          title={level ? `Your level: ${level}` : "Find your level"}
          ar={level ? "تقدر تغيّره في أي وقت" : "حوالي 3 دقايق، عشان نعرف تبدأ منين"}
        />
        <Step
          number={2}
          state={hasWords ? "done" : needsLevel ? "later" : "now"}
          href={hasWords && !courseLesson ? "/learn?tab=path" : lesson.href}
          title={hasWords ? "Added to your review" : needsLevel ? "Do your first lesson" : lesson.title}
          ar={hasWords ? "تقدر ترجع لدروسك في أي وقت" : courseLesson ? "اكتب كلمات الدرس أو استورد صفحته" : "قاعدة وكام كلمة، وضيف كلماته للمراجعة"}
        />
        <Step
          number={3}
          state={hasWords ? "now" : "later"}
          href="/vault"
          title={hasWords ? `Review ${dueCards} ${dueCards === 1 ? "card" : "cards"}` : "Review its words"}
          ar="هنفكّرك بيها قبل ما تنساها"
        />
      </ol>
      <div className="flex flex-wrap gap-x-5">
        {!courseLesson ? (
          <Link href="/learn?tab=course" className={QUIET_LINK}>
            {courseHome?.courseCount ? "Open my course" : "I'm taking a course"}
          </Link>
        ) : null}
        <button type="button" onClick={onAddWord} className={QUIET_LINK}>
          Just add a word
        </button>
      </div>
    </div>
  );
}

function Step({
  number,
  state,
  href,
  title,
  ar,
}: {
  number: number;
  state: "done" | "now" | "open" | "later";
  href?: string;
  title: string;
  ar: string;
}) {
  const isNow = state === "now";
  const box = "flex min-h-16 items-center gap-3 rounded-xl px-4 py-2.5";
  const body = (
    <>
      {state === "done" ? (
        <CheckCircle2 className="size-6 shrink-0 text-success" aria-label="Done" />
      ) : (
        <span
          aria-hidden="true"
          className={cn(
            "inline-flex size-6 shrink-0 items-center justify-center rounded-full border text-xs font-bold",
            isNow ? "border-current" : "border-border-strong",
          )}
        >
          {number}
        </span>
      )}
      <span className="min-w-0 flex-1">
        <span className="block text-sm font-semibold [overflow-wrap:anywhere]">{title}</span>
        <ArText className={cn("block text-left text-xs leading-relaxed", isNow ? "opacity-90" : "text-ink-muted")}>
          {ar}
        </ArText>
      </span>
    </>
  );
  return (
    <li>
      {href && state !== "later" ? (
        <Link
          href={href}
          aria-current={isNow ? "step" : undefined}
          className={cn(
            box,
            "transition-colors",
            isNow
              ? "bg-primary text-primary-foreground shadow-xs hover:bg-primary-hover"
              : "border border-border bg-surface text-ink hover:bg-surface-muted",
          )}
        >
          {body}
          <ArrowRight className="size-4 shrink-0" aria-hidden="true" />
        </Link>
      ) : (
        <div className={cn(box, "border border-dashed border-border text-ink-muted")}>{body}</div>
      )}
    </li>
  );
}
