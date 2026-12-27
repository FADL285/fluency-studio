"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, BookOpen, Layers, Library, ListChecks, Loader2, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { AudioButton } from "@/components/interactive-text/audio-button";
import { ArText, EnText } from "@/components/layout/bidi-text";
import { PendingExplanation } from "@/components/layout/pending-explanation";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Disclosure } from "@/components/ui/disclosure";
import { Input } from "@/components/ui/input";
import { Progress } from "@/components/ui/progress";
import { Textarea } from "@/components/ui/textarea";
import { announceCourseChange, courseRequest, isNotFound, pluralize } from "@/features/courses/api";
import { containsArabic, MAX_WORDS_PER_PASTE, parseWordLines } from "@/lib/courses/parse";
import { buildLessonQuiz } from "@/lib/courses/quiz";
import type { AddWordsResult, LessonDetailDto } from "@/lib/courses/types";
import { cn } from "@/lib/utils";

function BidiBlock({ text, className }: { text: string; className?: string }) {
  return containsArabic(text) ? (
    <ArText as="p" className={cn("whitespace-pre-line", className)}>
      {text}
    </ArText>
  ) : (
    <EnText as="p" className={cn("whitespace-pre-line", className)}>
      {text}
    </EnText>
  );
}

export function LessonView({ lessonId }: { lessonId: string }) {
  const router = useRouter();
  const [detail, setDetail] = React.useState<LessonDetailDto | null>(null);
  const [notFound, setNotFound] = React.useState(false);
  const [loadError, setLoadError] = React.useState<string | null>(null);
  const [reloadKey, setReloadKey] = React.useState(0);

  // Refresh after a save; keeps what is on screen if the refresh fails.
  const reload = React.useCallback(async () => {
    try {
      setDetail(await courseRequest<LessonDetailDto>(`/api/lessons/${lessonId}`));
      setLoadError(null);
    } catch (error) {
      if (isNotFound(error)) setNotFound(true);
      else
        toast.error("Saved, but couldn't refresh the lesson.", {
          action: { label: "Retry", onClick: () => setReloadKey((k) => k + 1) },
        });
    }
  }, [lessonId]);

  React.useEffect(() => {
    let active = true;
    courseRequest<LessonDetailDto>(`/api/lessons/${lessonId}`)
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
  }, [lessonId, reloadKey]);

  /** Whether it is gone, and the page with it. */
  const deleteLesson = async (): Promise<boolean> => {
    if (!detail) return false;
    try {
      await courseRequest(`/api/lessons/${lessonId}`, { method: "DELETE" });
      announceCourseChange();
      toast.success("Lesson removed. Its words stay in Review.");
      router.push(`/courses/${detail.course.id}`);
      return true;
    } catch (error) {
      toast.error((error as Error).message);
      return false;
    }
  };

  if (notFound) {
    return (
      <div className="mx-auto max-w-3xl">
        <Card className="p-6 text-center">
          <p className="text-sm text-ink-muted">This lesson doesn&apos;t exist anymore.</p>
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
        <div className="h-40 w-full rounded-2xl bg-surface-muted motion-safe:animate-pulse" />
      </div>
    );
  }

  const { lesson, course, words, grammar } = detail;
  const itemCount = words.length + grammar.length;
  const hasItems = itemCount > 0;
  const canQuiz = buildLessonQuiz(detail).length > 0;

  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-6">
      {loadError ? (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-danger/30 bg-danger-soft/60 p-3 text-sm text-danger"
        >
          <span>Couldn&apos;t refresh the lesson. {loadError}</span>
          <Button variant="outline" size="sm" onClick={() => setReloadKey((k) => k + 1)}>
            Try again
          </Button>
        </div>
      ) : null}

      <header className="flex flex-col gap-3 border-b border-border pb-5">
        <Link
          href={`/courses/${course.id}`}
          className="inline-flex min-h-11 w-fit items-center gap-1 text-sm font-medium text-ink-muted hover:text-ink"
        >
          <ArrowLeft className="size-4 shrink-0" aria-hidden="true" />
          {course.title}
        </Link>
        <h1 className="font-display text-2xl font-bold tracking-tight text-ink sm:text-3xl">
          {lesson.title}
        </h1>
        {hasItems ? (
          <>
            <div className="space-y-1">
              <Progress value={lesson.learnedCount} max={itemCount} label="Lesson progress" />
              <p className="text-xs text-ink-muted">
                {lesson.learnedCount} of {itemCount} remembered well
              </p>
            </div>
            <LessonActions lesson={lesson} canQuiz={canQuiz} />
          </>
        ) : (
          <ArText as="p" className="text-sm text-ink-muted">
            ابدأ بالكلمات اللي أخدتها في الدرس، وبعدها ضيف قواعد الجرامر بأمثلتها.
          </ArText>
        )}
      </header>

      {words.length > 0 ? (
        <section className="flex flex-col gap-3" aria-labelledby="words-heading">
          <h2
            id="words-heading"
            className="flex items-center gap-2 font-display text-xl font-bold text-ink"
          >
            <Library className="size-5 text-primary" aria-hidden="true" />
            Words
            <span className="text-sm font-normal text-ink-muted">({words.length})</span>
          </h2>

          <ul className="divide-y divide-border rounded-2xl border border-border bg-surface">
            {words.map((word) => (
              <li key={word.id} className="flex items-start gap-3 p-3.5">
                <div className="min-w-0 flex-1 space-y-0.5">
                  <p className="flex flex-wrap items-baseline gap-x-2">
                    <EnText className="font-semibold text-ink">{word.term}</EnText>
                    {word.ipa ? (
                      <span className="font-mono text-xs text-ink-muted">{word.ipa}</span>
                    ) : null}
                  </p>
                  {word.primaryMeaningAr ? (
                    <ArText as="p" className="text-left text-sm text-ink-muted">
                      {word.primaryMeaningAr}
                    </ArText>
                  ) : (
                    <PendingExplanation />
                  )}
                </div>
                <AudioButton text={word.term} accent="US" label="" size="sm" variant="ghost" />
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {grammar.length > 0 ? (
        <section className="flex flex-col gap-3" aria-labelledby="grammar-heading">
          <h2
            id="grammar-heading"
            className="flex items-center gap-2 font-display text-xl font-bold text-ink"
          >
            <BookOpen className="size-5 text-primary" aria-hidden="true" />
            Grammar
            <span className="text-sm font-normal text-ink-muted">({grammar.length})</span>
          </h2>

          {grammar.map((note) => (
            <Card key={note.id} className="flex flex-col gap-3 p-4">
              <EnText as="p" className="font-semibold text-ink">
                {note.title}
              </EnText>
              <BidiBlock text={note.explanationAr} className="text-sm text-ink" />
              {note.examples.length > 0 ? (
                <ul className="space-y-1.5">
                  {note.examples.map((example, index) => (
                    <li
                      key={`${index}-${example.sentenceEn.slice(0, 12)}`}
                      className="flex items-center justify-between gap-2 rounded-xl bg-surface-muted/60 px-3 py-2"
                    >
                      <EnText className="text-sm text-ink">{example.sentenceEn}</EnText>
                      <AudioButton
                        text={example.sentenceEn}
                        accent="US"
                        label=""
                        size="sm"
                        variant="ghost"
                      />
                    </li>
                  ))}
                </ul>
              ) : null}
            </Card>
          ))}
        </section>
      ) : null}

      <div className="border-t border-border pt-2">
        {/* An empty lesson starts with its forms open. */}
        <Disclosure title={hasItems ? "Edit this lesson" : "Add words and rules"} defaultOpen={!hasItems}>
          <div className="flex flex-col gap-3">
            <AddWordsForm lessonId={lesson.id} onAdded={reload} />
            <AddGrammarForm lessonId={lesson.id} onAdded={reload} />
            <RemoveLesson onRemove={deleteLesson} />
          </div>
        </Disclosure>
      </div>
    </div>
  );
}

/** One main thing to do: review while cards are due, then the quiz. */
function LessonActions({ lesson, canQuiz }: { lesson: LessonDetailDto["lesson"]; canQuiz: boolean }) {
  const quizFirst = canQuiz && lesson.dueCount === 0;
  const review = (
    <Link
      key="review"
      href={`/vault?lessonId=${lesson.id}`}
      className={cn(buttonVariants({ variant: quizFirst ? "outline" : "primary" }), "gap-2")}
    >
      <Layers className="size-4" aria-hidden="true" />
      {lesson.dueCount > 0 ? `Review this lesson (${lesson.dueCount})` : "Practice this lesson"}
    </Link>
  );
  const quiz = canQuiz ? (
    <Link
      key="quiz"
      href={`/lessons/${lesson.id}/quiz`}
      className={cn(buttonVariants({ variant: quizFirst ? "primary" : "outline" }), "gap-2")}
    >
      <ListChecks className="size-4" aria-hidden="true" />
      {lesson.lastQuiz ? `Quiz again (last: ${lesson.lastQuiz.correct}/${lesson.lastQuiz.total})` : "Take the quiz"}
    </Link>
  ) : null;
  return (
    <div className="flex flex-col gap-2 sm:flex-row">
      {quizFirst ? [quiz, review] : [review, quiz]}
    </div>
  );
}

function RemoveLesson({ onRemove }: { onRemove: () => Promise<boolean> }) {
  const [confirming, setConfirming] = React.useState(false);
  const [removing, setRemoving] = React.useState(false);
  const remove = async () => {
    setRemoving(true);
    if (!(await onRemove())) setRemoving(false);
  };
  if (!confirming) {
    return (
      <Button variant="ghost" className="w-fit gap-1.5 text-ink-muted" onClick={() => setConfirming(true)}>
        <Trash2 className="size-4" aria-hidden="true" />
        Remove lesson
      </Button>
    );
  }
  return (
    <div className="flex flex-wrap items-center gap-2">
      <p className="text-sm text-ink-muted">Remove this lesson? Its words stay in Review.</p>
      <Button variant="danger" disabled={removing} onClick={() => void remove()}>
        Remove lesson
      </Button>
      <Button variant="ghost" disabled={removing} onClick={() => setConfirming(false)}>
        Keep it
      </Button>
    </div>
  );
}

function AddWordsForm({ lessonId, onAdded }: { lessonId: string; onAdded: () => Promise<void> }) {
  const [text, setText] = React.useState("");
  const [saving, setSaving] = React.useState(false);
  const count = React.useMemo(() => parseWordLines(text).length, [text]);
  const tooMany = count > MAX_WORDS_PER_PASTE;

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (count === 0 || tooMany || saving) return;
    setSaving(true);
    try {
      const { result } = await courseRequest<{ result: AddWordsResult }>(
        `/api/lessons/${lessonId}/words`,
        { method: "POST", body: { text } },
      );
      const parts = [`Added ${pluralize(result.added, "word")}`];
      if (result.alreadySaved > 0) parts.push(`${result.alreadySaved} already saved`);
      if (result.failed.length > 0) {
        toast.warning(`${parts.join(", ")}. Couldn't add: ${result.failed.join(", ")}`);
        setText(result.failed.join("\n"));
      } else {
        toast.success(`${parts.join(", ")}.`);
        setText("");
      }
      await onAdded();
      if (typeof window !== "undefined") {
        window.dispatchEvent(new CustomEvent("fluency:vocab-updated"));
      }
    } catch (error) {
      toast.error((error as Error).message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={submit} className="flex flex-col gap-2 rounded-2xl border border-border bg-surface p-4">
      <label htmlFor="lesson-words" className="text-sm font-medium text-ink">
        Paste the lesson&apos;s words, one per line
      </label>
      <Textarea
        id="lesson-words"
        value={text}
        onChange={(e) => setText(e.target.value)}
        rows={5}
        dir="auto"
        readOnly={saving}
        placeholder={"commute\nget used to - يتعوّد على\nrarely"}
      />
      <p className={cn("text-xs", tooMany ? "text-danger" : "text-ink-muted")}>
        {tooMany
          ? `That's ${count} words. Add up to ${MAX_WORDS_PER_PASTE} at a time.`
          : "Add the Arabic meaning after a dash if you want yours. Otherwise we fill it in with pronunciation and examples."}
      </p>
      <Button type="submit" disabled={count === 0 || tooMany || saving} className="w-fit gap-2">
        {saving ? (
          <Loader2 className="size-4 animate-spin" aria-hidden="true" />
        ) : (
          <Plus className="size-4" aria-hidden="true" />
        )}
        {saving ? "Adding…" : count > 0 ? `Add ${pluralize(count, "word")}` : "Add words"}
      </Button>
    </form>
  );
}

function AddGrammarForm({ lessonId, onAdded }: { lessonId: string; onAdded: () => Promise<void> }) {
  const [open, setOpen] = React.useState(false);
  const [title, setTitle] = React.useState("");
  const [explanation, setExplanation] = React.useState("");
  const [examples, setExamples] = React.useState("");
  const [saving, setSaving] = React.useState(false);

  if (!open) {
    return (
      <Button variant="outline" className="w-fit gap-2" onClick={() => setOpen(true)}>
        <Plus className="size-4" aria-hidden="true" />
        Add a grammar rule
      </Button>
    );
  }

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!title.trim() || !explanation.trim() || saving) return;
    setSaving(true);
    try {
      await courseRequest(`/api/lessons/${lessonId}/grammar`, {
        method: "POST",
        body: { title, explanation, examples },
      });
      toast.success("Grammar rule added to your reviews.");
      setTitle("");
      setExplanation("");
      setExamples("");
      setOpen(false);
      await onAdded();
      if (typeof window !== "undefined") {
        window.dispatchEvent(new CustomEvent("fluency:vocab-updated"));
      }
    } catch (error) {
      toast.error((error as Error).message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={submit} className="flex flex-col gap-3 rounded-2xl border border-border bg-surface p-4">
      <label className="flex flex-col gap-1.5 text-sm font-medium text-ink">
        Rule
        <Input
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="e.g. Present perfect: have/has + past participle"
          maxLength={160}
          autoFocus
          required
          readOnly={saving}
        />
      </label>
      <label className="flex flex-col gap-1.5 text-sm font-medium text-ink">
        How it works
        <Textarea
          value={explanation}
          onChange={(e) => setExplanation(e.target.value)}
          rows={3}
          dir="auto"
          placeholder="بنستخدمه لحاجة حصلت ولسه ليها أثر دلوقتي… (English or Arabic)"
          maxLength={4000}
          required
          readOnly={saving}
        />
      </label>
      <label className="flex flex-col gap-1.5 text-sm font-medium text-ink">
        <span>
          Examples <span className="font-normal text-ink-muted">(one per line)</span>
        </span>
        <Textarea
          value={examples}
          onChange={(e) => setExamples(e.target.value)}
          rows={3}
          placeholder={"I have lived here for five years.\nShe has just finished her homework."}
          maxLength={4000}
          readOnly={saving}
        />
      </label>
      <div className="flex gap-2">
        <Button
          type="submit"
          disabled={!title.trim() || !explanation.trim() || saving}
          className="gap-2"
        >
          {saving ? <Loader2 className="size-4 animate-spin" aria-hidden="true" /> : null}
          Save rule
        </Button>
        <Button type="button" variant="ghost" disabled={saving} onClick={() => setOpen(false)}>
          Cancel
        </Button>
      </div>
    </form>
  );
}
