import { ArText } from "@/components/layout/bidi-text";
import { ExamQuestionCard } from "@/features/exams/exam-question";
import type { ExamInput, RetakeAnswer } from "@/lib/exams/schemas";

function Points({ title, points, dotClass }: { title: string; points: string[]; dotClass: string }) {
  if (points.length === 0) return null;
  return (
    <section className="space-y-2 rounded-2xl border border-border bg-surface p-4">
      <h2 className="text-sm font-semibold text-ink">{title}</h2>
      <ul className="space-y-1.5" dir="rtl">
        {points.map((point, i) => (
          <li key={`${i}-${point}`} className="flex gap-2">
            <span aria-hidden="true" className={`mt-2.5 size-1.5 shrink-0 rounded-full ${dotClass}`} />
            <ArText as="span" className="text-sm text-ink">
              {point}
            </ArText>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** Everything an exam holds. The same before it is saved and after. */
export function ExamBody({ exam, retake }: { exam: ExamInput; retake?: RetakeAnswer[] }) {
  return (
    <div className="space-y-5">
      {exam.summaryAr ? (
        <ArText as="p" className="whitespace-pre-line text-sm leading-relaxed text-ink">
          {exam.summaryAr}
        </ArText>
      ) : null}
      {exam.strengths.length + exam.weakPoints.length > 0 ? (
        <div className="grid gap-3 sm:grid-cols-2">
          <Points title="Strong points" points={exam.strengths} dotClass="bg-success" />
          <Points title="To work on" points={exam.weakPoints} dotClass="bg-accent" />
        </div>
      ) : null}
      <ol className="space-y-3">
        {exam.questions.map((question, i) => (
          <ExamQuestionCard
            key={i}
            number={i + 1}
            question={question}
            retake={retake?.find((answer) => answer.question === i)}
          />
        ))}
      </ol>
    </div>
  );
}
