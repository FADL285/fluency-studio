"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, ChevronRight, Layers, Loader2, Plus, Sparkles, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { announceCourseChange, courseRequest, isNotFound, pluralize } from "@/features/courses/api";
import { ImportSessionCard } from "@/features/courses/import-session";
import { CourseProgressLine } from "@/features/courses/progress-line";
import type { CourseDetailDto, LessonSummaryDto } from "@/lib/courses/types";
import { cn } from "@/lib/utils";

export function CourseView({ courseId }: { courseId: string }) {
  const router = useRouter();
  const [detail, setDetail] = React.useState<CourseDetailDto | null>(null);
  const [notFound, setNotFound] = React.useState(false);
  const [loadError, setLoadError] = React.useState<string | null>(null);
  const [reloadKey, setReloadKey] = React.useState(0);
  const [lessonTitle, setLessonTitle] = React.useState("");
  const [adding, setAdding] = React.useState(false);
  const [confirmDelete, setConfirmDelete] = React.useState(false);
  const [deleting, setDeleting] = React.useState(false);
  const [importing, setImporting] = React.useState(false);

  React.useEffect(() => {
    let active = true;
    courseRequest<CourseDetailDto>(`/api/courses/${courseId}`)
      .then((data) => {
        if (!active) return;
        setDetail(data);
        setLoadError(null);
      })
      .catch((error: unknown) => {
        if (!active) return;
        if (isNotFound(error)) setNotFound(true);
        else setLoadError((error as Error).message);
      });
    return () => {
      active = false;
    };
  }, [courseId, reloadKey]);

  const addLesson = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!lessonTitle.trim() || adding) return;
    setAdding(true);
    try {
      const { lesson } = await courseRequest<{ lesson: LessonSummaryDto }>(
        `/api/courses/${courseId}/lessons`,
        { method: "POST", body: { title: lessonTitle } },
      );
      announceCourseChange();
      router.push(`/lessons/${lesson.id}`);
    } catch (error) {
      toast.error((error as Error).message);
      setAdding(false);
    }
  };

  const deleteCourse = async () => {
    setDeleting(true);
    try {
      await courseRequest(`/api/courses/${courseId}`, { method: "DELETE" });
      announceCourseChange();
      toast.success("Course removed. Your saved words are still in Review.");
      router.push("/learn");
    } catch (error) {
      toast.error((error as Error).message);
      setDeleting(false);
    }
  };

  if (notFound) {
    return (
      <div className="mx-auto max-w-3xl">
        <Card className="p-6 text-center">
          <p className="text-sm text-ink-muted">This course doesn&apos;t exist anymore.</p>
          <Link href="/learn" className={cn(buttonVariants({ variant: "outline" }), "mt-3")}>
            Back to my courses
          </Link>
        </Card>
      </div>
    );
  }

  if (!detail && loadError) {
    return (
      <div className="mx-auto max-w-3xl">
        <Card className="p-6 text-center">
          <p className="text-sm text-ink-muted">{loadError}</p>
          <Button variant="outline" className="mt-3" onClick={() => setReloadKey((k) => k + 1)}>
            Try again
          </Button>
        </Card>
      </div>
    );
  }

  if (!detail) {
    return (
      <div className="mx-auto flex max-w-3xl flex-col gap-4">
        <div className="h-8 w-56 rounded-full bg-surface-muted motion-safe:animate-pulse" />
        <div className="h-32 w-full rounded-2xl bg-surface-muted motion-safe:animate-pulse" />
      </div>
    );
  }

  const { course, lessons } = detail;
  const hasItems = course.wordCount + course.grammarCount > 0;

  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-6">
      <header className="flex flex-col gap-3 border-b border-border pb-5">
        <Link
          href="/learn"
          className="inline-flex w-fit items-center gap-1 text-xs font-medium text-ink-muted hover:text-ink"
        >
          <ArrowLeft className="size-3.5" aria-hidden="true" />
          My courses
        </Link>
        <div className="space-y-1">
          <h1 className="font-display text-3xl font-bold tracking-tight text-ink">
            {course.title}
          </h1>
          <p className="text-sm text-ink-muted">
            {course.provider ? `${course.provider} · ` : ""}
            {pluralize(course.lessonCount, "lesson")}
          </p>
        </div>
        <CourseProgressLine counts={course} label="Course progress" />
        {hasItems ? (
          <Link
            href={`/vault?courseId=${course.id}`}
            className={cn(buttonVariants({ variant: "primary" }), "w-fit gap-2")}
          >
            <Layers className="size-4" aria-hidden="true" />
            {course.dueCount > 0
              ? `Review the course (${course.dueCount})`
              : "Practice the whole course"}
          </Link>
        ) : null}
      </header>

      <section className="flex flex-col gap-3" aria-labelledby="lessons-heading">
        <h2 id="lessons-heading" className="font-display text-xl font-bold text-ink">
          Lessons
        </h2>

        {lessons.length > 0 ? (
          <ol className="flex flex-col gap-2">
            {lessons.map((lesson, index) => (
              <li key={lesson.id}>
                <Link
                  href={`/lessons/${lesson.id}`}
                  className="flex items-center gap-3 rounded-2xl border border-border bg-surface p-4 transition-colors hover:border-border-strong hover:bg-surface-muted"
                >
                  <span className="inline-flex size-9 shrink-0 items-center justify-center rounded-xl bg-primary-soft font-mono text-sm font-semibold text-primary">
                    {index + 1}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-semibold text-ink">{lesson.title}</span>
                    <span className="block text-xs text-ink-muted">
                      {pluralize(lesson.wordCount, "word")} ·{" "}
                      {pluralize(lesson.grammarCount, "rule")}
                      {lesson.dueCount > 0 ? (
                        <span className="font-semibold text-primary">
                          {" "}
                          · {lesson.dueCount} to review
                        </span>
                      ) : null}
                    </span>
                  </span>
                  <ChevronRight className="size-4 shrink-0 text-ink-muted" aria-hidden="true" />
                </Link>
              </li>
            ))}
          </ol>
        ) : (
          <p className="text-sm text-ink-muted">
            No lessons yet. Import the session you just had (slides, PDF or a link), or add it by hand.
          </p>
        )}

        {importing ? (
          <ImportSessionCard
            courseId={course.id}
            onClose={() => {
              setImporting(false);
              // A partial save may have created a lesson; show it.
              setReloadKey((k) => k + 1);
            }}
          />
        ) : (
          <Button
            variant={lessons.length === 0 ? "primary" : "outline"}
            className="w-fit gap-2"
            onClick={() => setImporting(true)}
          >
            <Sparkles className="size-4" aria-hidden="true" />
            Import a lesson
          </Button>
        )}

        {importing ? null : (
          <form onSubmit={addLesson} className="flex flex-col gap-2 sm:flex-row">
            <label className="sr-only" htmlFor="new-lesson-title">
              New lesson name
            </label>
            <Input
              id="new-lesson-title"
              value={lessonTitle}
              onChange={(e) => setLessonTitle(e.target.value)}
              placeholder={`Lesson ${lessons.length + 1}: e.g. Present perfect`}
              maxLength={160}
              className="flex-1"
            />
            <Button type="submit" disabled={!lessonTitle.trim() || adding} className="gap-2">
              {adding ? (
                <Loader2 className="size-4 animate-spin" aria-hidden="true" />
              ) : (
                <Plus className="size-4" aria-hidden="true" />
              )}
              Add lesson
            </Button>
          </form>
        )}
      </section>

      <footer className="border-t border-border pt-4">
        {confirmDelete ? (
          <div className="flex flex-wrap items-center gap-2">
            <p className="text-sm text-ink-muted">
              Remove this course? Your words stay in Review.
            </p>
            <Button variant="danger" size="sm" disabled={deleting} onClick={() => void deleteCourse()}>
              Remove course
            </Button>
            <Button variant="ghost" size="sm" onClick={() => setConfirmDelete(false)}>
              Keep it
            </Button>
          </div>
        ) : (
          <Button
            variant="ghost"
            size="sm"
            className="gap-1.5 text-ink-muted"
            onClick={() => setConfirmDelete(true)}
          >
            <Trash2 className="size-3.5" aria-hidden="true" />
            Remove course
          </Button>
        )}
      </footer>
    </div>
  );
}
