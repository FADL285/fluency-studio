"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, Mic, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { announceCourseChange, courseRequest } from "@/features/courses/api";
import { ExamBody } from "@/features/exams/exam-body";
import { formatExamDay } from "@/features/exams/format";
import { ExamLoadState, isExamGone } from "@/features/exams/load-state";
import { studyDayKey } from "@/lib/daily-plan/study-day";
import { countFixed } from "@/lib/exams/compare";
import { useExamQuery } from "@/lib/query/exam-queries";
import { cn } from "@/lib/utils";

export function ExamView({ examId }: { examId: string }) {
  const { data: exam, error, refetch } = useExamQuery(examId);
  const lastRetake = exam?.retakes.at(0);
  const mistakeCount = exam?.questions.reduce((sum, question) => sum + question.mistakes.length, 0) ?? 0;

  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-5">
      <Link
        href="/exams"
        className="inline-flex min-h-11 w-fit items-center gap-1 text-sm font-medium text-ink-muted hover:text-ink"
      >
        <ArrowLeft className="size-4 shrink-0" aria-hidden="true" />
        My exams
      </Link>
      {!exam || isExamGone(error) ? (
        <ExamLoadState error={error} onRetry={() => void refetch()} />
      ) : (
        <>
          <header className="space-y-3">
            <div className="flex items-start justify-between gap-3">
              <h1 className="min-w-0 font-display text-2xl font-bold tracking-tight text-ink [overflow-wrap:anywhere] sm:text-3xl">
                {exam.title}
              </h1>
              {exam.score ? (
                <Badge variant="primary" className="mt-1 shrink-0 text-sm">
                  {exam.score}
                </Badge>
              ) : null}
            </div>
            <p className="text-sm text-ink-muted">
              {formatExamDay(exam.takenOn)}
              {exam.course ? (
                <>
                  {" · "}
                  <Link href={`/courses/${exam.course.id}`} className="underline-offset-2 hover:underline">
                    {exam.course.title}
                  </Link>
                </>
              ) : null}
            </p>
            {lastRetake ? (
              <p className="text-sm font-medium text-ink">
                {mistakeCount > 0
                  ? `Last retake: ${countFixed(lastRetake.answers)} of ${mistakeCount} old mistakes fixed`
                  : "You took it again"}
                <span className="font-normal text-ink-muted"> · {formatExamDay(studyDayKey(new Date(lastRetake.createdAt)))}</span>
              </p>
            ) : null}
            <Link
              href={`/exams/${exam.id}/retake`}
              className={cn(buttonVariants({ variant: "primary", size: "lg" }), "w-full gap-2 sm:w-fit")}
            >
              <Mic className="size-4" aria-hidden="true" />
              Take it again
            </Link>
          </header>
          <ExamBody exam={exam} retake={lastRetake?.answers} />
          <RemoveExam examId={exam.id} />
        </>
      )}
    </div>
  );
}

function RemoveExam({ examId }: { examId: string }) {
  const router = useRouter();
  const [asking, setAsking] = React.useState(false);
  const [removing, setRemoving] = React.useState(false);

  const remove = async () => {
    setRemoving(true);
    try {
      await courseRequest(`/api/exams/${examId}`, { method: "DELETE" });
      router.push("/exams");
      announceCourseChange();
    } catch (cause) {
      toast.error((cause as Error).message);
      setRemoving(false);
    }
  };

  return (
    <footer className="border-t border-border pt-4">
      {asking ? (
        <div className="flex flex-wrap items-center gap-2">
          <p className="text-sm text-ink-muted">Remove this exam and its retakes? Your review cards stay.</p>
          <Button variant="danger" disabled={removing} onClick={() => void remove()}>
            Remove exam
          </Button>
          <Button variant="ghost" disabled={removing} onClick={() => setAsking(false)}>
            Keep it
          </Button>
        </div>
      ) : (
        <Button variant="ghost" className="gap-1.5 text-ink-muted" onClick={() => setAsking(true)}>
          <Trash2 className="size-4" aria-hidden="true" />
          Remove exam
        </Button>
      )}
    </footer>
  );
}
