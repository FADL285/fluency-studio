"use client";

import * as React from "react";
import Link from "next/link";
import { ArrowLeft, ChevronRight, ClipboardCheck, Plus } from "lucide-react";
import { ArText } from "@/components/layout/bidi-text";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { AddExam } from "@/features/exams/add-exam";
import { formatExamDay } from "@/features/exams/format";
import { ExamLoadState } from "@/features/exams/load-state";
import type { ExamSummaryDto, LevelTestDto } from "@/lib/exams/types";
import { useExamsQuery } from "@/lib/query/exam-queries";

const ROW =
  "flex min-h-14 items-center gap-3 rounded-2xl border border-border bg-surface p-4 transition-colors hover:border-border-strong hover:bg-surface-muted";

function Row({ href, title, detail, score }: { href: string; title: string; detail: string; score: string }) {
  return (
    <li>
      <Link href={href} className={ROW}>
        <span className="min-w-0 flex-1">
          <span className="block font-semibold text-ink [overflow-wrap:anywhere]">{title}</span>
          <span className="block text-xs text-ink-muted">{detail}</span>
        </span>
        {score ? <Badge variant="primary">{score}</Badge> : null}
        <ChevronRight className="size-4 shrink-0 text-ink-muted" aria-hidden="true" />
      </Link>
    </li>
  );
}

function examDetail({ takenOn, course, mistakeCount, fixedCount }: ExamSummaryDto): string {
  const parts = [formatExamDay(takenOn)];
  if (course) parts.push(course.title);
  if (fixedCount !== null && mistakeCount > 0) parts.push(`${fixedCount} of ${mistakeCount} mistakes fixed`);
  else if (fixedCount !== null) parts.push("taken again");
  return parts.join(" · ");
}

const testScore = ({ score, cefrLevel }: LevelTestDto) => (score === null ? cefrLevel : `${score}/100 · ${cefrLevel}`);

/** Every exam the learner took, and the general level tests kept in the IELTS section. */
export function ExamsView() {
  const { data, error, refetch } = useExamsQuery();
  const [adding, setAdding] = React.useState(false);

  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-5">
      <header className="space-y-2">
        <Link
          href="/learn"
          className="inline-flex min-h-11 w-fit items-center gap-1 text-sm font-medium text-ink-muted hover:text-ink"
        >
          <ArrowLeft className="size-4 shrink-0" aria-hidden="true" />
          Learn
        </Link>
        <div className="flex items-center justify-between gap-3">
          <h1 className="font-display text-2xl font-bold tracking-tight text-ink sm:text-3xl">My exams</h1>
          {adding || !data || data.exams.length === 0 ? null : (
            <Button variant="outline" className="gap-1.5" onClick={() => setAdding(true)}>
              <Plus className="size-4" aria-hidden="true" />
              Add
            </Button>
          )}
        </div>
      </header>

      {adding ? <AddExam onClose={() => setAdding(false)} /> : null}

      {!data ? <ExamLoadState error={error} onRetry={() => void refetch()} /> : null}

      {data && data.exams.length === 0 && !adding ? (
        <Card className="flex flex-col items-center gap-3 p-6 text-center">
          <ClipboardCheck className="size-8 text-primary" aria-hidden="true" />
          <h2 className="font-display text-xl font-bold text-ink">Keep your exams here</h2>
          <ArText as="p" className="text-center text-sm text-ink-muted">
            ضيف امتحان خدته، وشوف الإجابة الأحسن لكل سؤال، وبعدين امتحن فيه تاني وقارن.
          </ArText>
          <Button className="gap-1.5" onClick={() => setAdding(true)}>
            <Plus className="size-4" aria-hidden="true" />
            Add an exam
          </Button>
        </Card>
      ) : null}

      {data && data.exams.length > 0 ? (
        <ul className="space-y-2" aria-label="Exams">
          {data.exams.map((exam) => (
            <Row key={exam.id} href={`/exams/${exam.id}`} title={exam.title} detail={examDetail(exam)} score={exam.score} />
          ))}
        </ul>
      ) : null}

      {data && data.levelTests.length > 0 ? (
        <section className="space-y-2" aria-labelledby="level-tests-heading">
          <h2 id="level-tests-heading" className="text-sm font-semibold text-ink-muted">
            Level tests (EF SET, IELTS)
          </h2>
          <ul className="space-y-2">
            {data.levelTests.map((test) => (
              <Row
                key={test.id}
                href="/ielts?tab=placement"
                title={test.title}
                detail={formatExamDay(test.takenOn)}
                score={testScore(test)}
              />
            ))}
          </ul>
        </section>
      ) : null}
    </div>
  );
}
