"use client";

import * as React from "react";
import Link from "next/link";
import { ArrowRight, ClipboardCheck, GraduationCap, Loader2, Plus } from "lucide-react";
import { toast } from "sonner";
import { ArText } from "@/components/layout/bidi-text";
import { useStudioSession } from "@/components/layout/studio-session";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { announceCourseChange, courseRequest, pluralize } from "@/features/courses/api";
import { CourseProgressLine } from "@/features/courses/progress-line";
import type { CourseSummaryDto } from "@/lib/courses/types";
import { cn } from "@/lib/utils";

/** "My course" tab: the learner's own courses and a form to add one. */
export function CoursesHub() {
  const [courses, setCourses] = React.useState<CourseSummaryDto[] | null>(null);
  const { dailySummary } = useStudioSession();
  const [loadError, setLoadError] = React.useState(false);
  const [showForm, setShowForm] = React.useState(false);

  const load = React.useCallback(async () => {
    try {
      const data = await courseRequest<{ courses: CourseSummaryDto[] }>("/api/courses");
      setCourses(data.courses);
      setLoadError(false);
    } catch {
      setLoadError(true);
    }
  }, []);

  React.useEffect(() => {
    let active = true;
    courseRequest<{ courses: CourseSummaryDto[] }>("/api/courses")
      .then((data) => {
        if (active) setCourses(data.courses);
      })
      .catch(() => {
        if (active) setLoadError(true);
      });
    return () => {
      active = false;
    };
  }, []);

  if (loadError && !courses) {
    return (
      <Card className="p-6 text-center">
        <p className="text-sm text-ink-muted">Could not load your courses.</p>
        <Button variant="outline" className="mt-3" onClick={() => void load()}>
          Try again
        </Button>
      </Card>
    );
  }

  if (!courses) {
    return (
      <Card className="p-6">
        <div className="h-5 w-40 rounded-full bg-surface-muted motion-safe:animate-pulse" />
        <div className="mt-3 h-16 w-full rounded-xl bg-surface-muted motion-safe:animate-pulse" />
      </Card>
    );
  }

  const handleCreated = (course: CourseSummaryDto) => {
    setCourses((prev) => [course, ...(prev ?? [])]);
    setShowForm(false);
  };

  if (courses.length === 0) {
    return (
      <Card className="border-primary/25 bg-gradient-to-br from-surface to-primary-soft/35 p-6 sm:p-8">
        <CardContent className="mx-auto flex max-w-lg flex-col items-center gap-4 p-0 text-center">
          <span className="inline-flex size-14 items-center justify-center rounded-2xl bg-primary-soft text-primary">
            <GraduationCap className="size-7" aria-hidden="true" />
          </span>
          <div className="space-y-2">
            <h2 className="font-display text-2xl font-bold text-ink">
              Bring your course here
            </h2>
            <p className="text-sm text-ink-muted">
              Taking a class? Add it, then add each lesson&apos;s words and grammar
              rules. We&apos;ll remind you to review them before you forget.
            </p>
            <ArText as="p" className="text-sm text-ink-muted text-center">
              ضيف الكورس اللي بتاخده، وكل درس حط فيه الكلمات والقواعد، وهنفكّرك
              تراجعهم في الوقت المناسب.
            </ArText>
          </div>
          <NewCourseForm onCreated={handleCreated} autoFocus={false} />
          <ExamsLink />
        </CardContent>
      </Card>
    );
  }

  // The course Today is on comes first, and continues with the same lesson.
  const current = dailySummary?.courseHome?.continueLesson;
  const ordered = [...courses].sort((a, b) => Number(b.id === current?.courseId) - Number(a.id === current?.courseId));

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-between gap-3">
        <h2 className="font-display text-xl font-bold text-ink">My courses</h2>
        {!showForm ? (
          <Button variant="outline" size="sm" className="gap-1.5" onClick={() => setShowForm(true)}>
            <Plus className="size-3.5" aria-hidden="true" />
            New course
          </Button>
        ) : null}
      </div>

      {showForm ? (
        <Card className="p-4">
          <NewCourseForm onCreated={handleCreated} onCancel={() => setShowForm(false)} />
        </Card>
      ) : null}

      <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        {ordered.map((course) => {
          const next =
            course.id === current?.courseId
              ? { id: current.lessonId, title: current.lessonTitle }
              : course.lastLesson;
          return (
          <li key={course.id}>
            <Card className="flex h-full flex-col gap-3 p-4 sm:gap-4 sm:p-5">
              <div className="space-y-1">
                <Link
                  href={`/courses/${course.id}`}
                  className="font-display text-lg font-bold text-ink hover:text-primary [overflow-wrap:anywhere]"
                >
                  {course.title}
                </Link>
                <p className="text-xs text-ink-muted">
                  {course.provider ? `${course.provider} · ` : ""}
                  {pluralize(course.lessonCount, "lesson")}
                </p>
              </div>
              <CourseProgressLine counts={course} label={`${course.title} progress`} />
              <div className="mt-auto flex flex-wrap gap-2">
                {next ? (
                  <Link
                    href={`/lessons/${next.id}`}
                    className={cn(buttonVariants({ variant: "primary", size: "sm" }), "max-w-full gap-1.5")}
                  >
                    <span className="min-w-0 truncate">Continue: {next.title}</span>
                    <ArrowRight className="size-3.5 shrink-0" aria-hidden="true" />
                  </Link>
                ) : null}
                <Link
                  href={`/courses/${course.id}`}
                  className={buttonVariants({
                    variant: next ? "ghost" : "primary",
                    size: "sm",
                  })}
                >
                  {course.lessonCount === 0 ? "Add your first lesson" : "All lessons"}
                </Link>
              </div>
            </Card>
          </li>
          );
        })}
      </ul>
      <ExamsLink />
    </div>
  );
}

function ExamsLink() {
  return (
    <Link
      href="/exams"
      className="flex min-h-14 w-full items-center gap-3 rounded-2xl border border-border bg-surface px-4 py-3 text-left transition-colors hover:border-border-strong hover:bg-surface-muted"
    >
      <ClipboardCheck className="size-5 shrink-0 text-primary" aria-hidden="true" />
      <span className="min-w-0 flex-1">
        <span className="block font-semibold text-ink">My exams</span>
        <span className="block text-xs text-ink-muted">See your results and take an exam again</span>
      </span>
      <ArrowRight className="size-4 shrink-0 text-ink-muted" aria-hidden="true" />
    </Link>
  );
}

function NewCourseForm({
  onCreated,
  onCancel,
  autoFocus = true,
}: {
  onCreated: (course: CourseSummaryDto) => void;
  onCancel?: () => void;
  autoFocus?: boolean;
}) {
  const [title, setTitle] = React.useState("");
  const [provider, setProvider] = React.useState("");
  const [saving, setSaving] = React.useState(false);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!title.trim() || saving) return;
    setSaving(true);
    try {
      const { course } = await courseRequest<{ course: CourseSummaryDto }>("/api/courses", {
        method: "POST",
        body: { title, provider: provider || null },
      });
      announceCourseChange();
      toast.success("Course added. Now add your first lesson.");
      onCreated(course);
    } catch (error) {
      toast.error((error as Error).message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={submit} className="flex w-full flex-col gap-3 text-left">
      <label className="flex flex-col gap-1.5 text-sm font-medium text-ink">
        Course name
        <Input
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="e.g. General English B1"
          maxLength={120}
          autoFocus={autoFocus}
          required
        />
      </label>
      <label className="flex flex-col gap-1.5 text-sm font-medium text-ink">
        <span>
          Where you take it <span className="font-normal text-ink-muted">(optional)</span>
        </span>
        <Input
          value={provider}
          onChange={(e) => setProvider(e.target.value)}
          placeholder="e.g. British Council"
          maxLength={120}
        />
      </label>
      <div className="flex gap-2">
        <Button type="submit" disabled={!title.trim() || saving} className="gap-2">
          {saving ? <Loader2 className="size-4 animate-spin" aria-hidden="true" /> : null}
          Add course
        </Button>
        {onCancel ? (
          <Button type="button" variant="ghost" onClick={onCancel}>
            Cancel
          </Button>
        ) : null}
      </div>
    </form>
  );
}
