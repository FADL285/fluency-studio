"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Check, FileText, Link2, Loader2, Sparkles, Upload, X } from "lucide-react";
import { toast } from "sonner";
import { ArText, EnText } from "@/components/layout/bidi-text";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { courseRequest, courseUpload, pluralize } from "@/features/courses/api";
import type {
  CourseSummaryDto,
  ImportItemStatus,
  ImportedGrammar,
  ImportedWord,
  SessionImportPreview,
  SessionImportResult,
} from "@/lib/courses/types";
import { cn } from "@/lib/utils";

type Source = "link" | "file" | "text";

const MAX_UPLOAD_MB = 4;

function CheckRow({
  checked,
  onToggle,
  label,
  disabled,
  children,
}: {
  checked: boolean;
  onToggle: () => void;
  label: string;
  disabled?: boolean;
  children: React.ReactNode;
}) {
  return (
    <li>
      <label
        className={cn(
          "flex items-start gap-3 rounded-xl border p-3 transition-colors",
          disabled ? "cursor-not-allowed" : "cursor-pointer",
          checked
            ? "border-primary/40 bg-primary-soft/40"
            : "border-border bg-surface opacity-60",
        )}
      >
        <input
          type="checkbox"
          className="peer sr-only"
          checked={checked}
          onChange={onToggle}
          disabled={disabled}
          aria-label={label}
        />
        <span
          aria-hidden="true"
          className={cn(
            "mt-0.5 inline-flex size-5 shrink-0 items-center justify-center rounded-md border peer-focus-visible:ring-2 peer-focus-visible:ring-primary",
            checked ? "border-primary bg-primary text-primary-foreground" : "border-border-strong",
          )}
        >
          {checked ? <Check className="size-3.5" /> : null}
        </span>
        <span className="min-w-0 flex-1 space-y-1">{children}</span>
      </label>
    </li>
  );
}

/** "Saved 3 new words and 1 rule. 2 were already in your Review." */
function saveSummary(result: SessionImportResult): string {
  const parts: string[] = [];
  if (result.wordsAdded + result.grammarAdded > 0) {
    parts.push(`Saved ${pluralize(result.wordsAdded, "new word")} and ${pluralize(result.grammarAdded, "rule")}.`);
  }
  if (result.linked > 0) parts.push(`Added ${pluralize(result.linked, "item")} you already review to the lesson.`);
  const alreadyHad = result.wordsAlreadySaved + result.skipped;
  if (alreadyHad > 0) {
    parts.push(`${pluralize(alreadyHad, "item")} ${alreadyHad === 1 ? "was" : "were"} already in your Review.`);
  }
  return parts.join(" ") || "Saved.";
}

const STATUS_BADGE: Record<ImportItemStatus, { label: string; className: string } | null> = {
  new: { label: "New", className: "bg-primary-soft text-primary" },
  saved: { label: "In your Review", className: "bg-surface-muted text-ink-muted" },
  known: { label: "Known well", className: "bg-accent/15 text-ink" },
  similar: { label: "Similar to", className: "bg-surface-muted text-ink-muted" },
};

function StatusBadge({ status, existing }: { status?: ImportItemStatus; existing?: string }) {
  const badge = status ? STATUS_BADGE[status] : null;
  if (!badge) return null;
  return (
    <span className={cn("inline-flex w-fit items-center rounded-full px-2 py-0.5 text-[11px] font-semibold", badge.className)}>
      {badge.label}
      {existing ? (
        <span className="ms-1 font-normal">
          {status === "similar" ? `“${existing}” in your Review` : `as “${existing}”`}
        </span>
      ) : null}
    </span>
  );
}

/** "review" saves straight into review; any other value is a course id. */
type Destination = "review" | (string & {});

/**
 * Turns any learning material (a web or PDF link, an uploaded PDF or photo, or
 * pasted text) into review cards. The AI suggests the words and grammar, each
 * marked against what the learner already has; they pick what to keep, and save
 * it straight into review or as a lesson in one of their courses.
 */
export function ImportSessionCard({
  courseId,
  onClose,
  initialUrl,
}: {
  /** Fixes the destination to this course (the course page). */
  courseId?: string;
  onClose?: () => void;
  initialUrl?: string;
}) {
  const router = useRouter();
  const [source, setSource] = React.useState<Source>("link");
  const [link, setLink] = React.useState(initialUrl ?? "");
  const [destination, setDestination] = React.useState<Destination>(courseId ?? "review");
  const [courses, setCourses] = React.useState<CourseSummaryDto[]>([]);
  const [sentUrl, setSentUrl] = React.useState<string | undefined>(undefined);
  const [text, setText] = React.useState("");
  const [file, setFile] = React.useState<File | null>(null);
  const [reading, setReading] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [preview, setPreview] = React.useState<SessionImportPreview | null>(null);
  const [title, setTitle] = React.useState("");
  const [keptWords, setKeptWords] = React.useState<boolean[]>([]);
  const [keptGrammar, setKeptGrammar] = React.useState<boolean[]>([]);
  const [saving, setSaving] = React.useState(false);
  // After a partial save: the lesson already created, and the items to retry into it.
  const [savedLessonId, setSavedLessonId] = React.useState<string | null>(null);

  React.useEffect(() => {
    if (courseId) return;
    let active = true;
    courseRequest<{ courses: CourseSummaryDto[] }>("/api/courses")
      .then((data) => {
        if (active) setCourses(data.courses);
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [courseId]);

  const toCourse = destination !== "review";
  const [failed, setFailed] = React.useState<{
    words: ImportedWord[];
    grammar: ImportedGrammar[];
  } | null>(null);

  const canRead =
    source === "link"
      ? link.trim().length > 0
      : source === "file"
        ? file !== null
        : text.trim().length >= 40;

  const pickFile = (picked: File | null) => {
    setError(null);
    if (picked && picked.size > MAX_UPLOAD_MB * 1024 * 1024) {
      setFile(null);
      setError(`That file is bigger than ${MAX_UPLOAD_MB} MB. Upload part of it, or share it as a link.`);
      return;
    }
    setFile(picked);
  };

  const readSlides = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!canRead || reading) return;
    setReading(true);
    setError(null);
    try {
      const url = "/api/import/preview";
      const { preview: result } =
        source === "file" && file
          ? await courseUpload<{ preview: SessionImportPreview }>(url, file)
          : await courseRequest<{ preview: SessionImportPreview }>(url, {
              method: "POST",
              body: source === "link" ? { url: link } : { text },
            });
      setPreview(result);
      setTitle(result.sessionTitle);
      setSentUrl(source === "link" ? link.trim() : undefined);
      // Only new items start ticked; what the learner already has is never saved twice.
      setKeptWords(result.words.map((w) => (w.status ?? "new") === "new"));
      setKeptGrammar(result.grammar.map((g) => (g.status ?? "new") === "new"));
    } catch (requestError) {
      setError((requestError as Error).message);
    } finally {
      setReading(false);
    }
  };

  // Existing items count only when they'll be linked into a lesson.
  const counts = (items: { existingId?: string }[] | undefined, kept: boolean[]) =>
    (items ?? []).filter((item, i) => kept[i] && (toCourse || !item.existingId)).length;
  const wordCount = counts(preview?.words, keptWords);
  const grammarCount = counts(preview?.grammar, keptGrammar);

  const save = async () => {
    if (!preview || saving || (toCourse && !title.trim())) return;
    // Items the learner already has only matter when they're linked into a lesson.
    const keep = <T extends { existingId?: string }>(item: T, kept: boolean | undefined) =>
      Boolean(kept) && (toCourse || !item.existingId);
    const words = failed ? failed.words : preview.words.filter((w, i) => keep(w, keptWords[i]));
    const grammar = failed ? failed.grammar : preview.grammar.filter((g, i) => keep(g, keptGrammar[i]));
    if (words.length + grammar.length === 0) return;
    setSaving(true);
    try {
      const { result } = await courseRequest<{ result: SessionImportResult }>("/api/import", {
        method: "POST",
        body: {
          title,
          destination: toCourse
            ? { type: "course", courseId: destination, lessonId: savedLessonId ?? undefined }
            : { type: "review" },
          sourceUrl: sentUrl,
          words,
          grammar,
        },
      });
      window.dispatchEvent(new Event("fluency:vocab-updated"));
      const failedCount = result.failedWords.length + result.failedGrammar.length;
      if (failedCount > 0) {
        // Stay here with the failed items so they can be retried into the same lesson.
        if (result.lessonId) setSavedLessonId(result.lessonId);
        setFailed({ words: result.failedWords, grammar: result.failedGrammar });
        setSaving(false);
        toast.warning(`${pluralize(failedCount, "item")} didn't save. Try again below.`);
        return;
      }
      toast.success(failed ? "Everything is saved now." : saveSummary(result));
      router.push(result.lessonId ? `/lessons/${result.lessonId}` : "/vault");
    } catch (requestError) {
      toast.error((requestError as Error).message);
      setSaving(false);
    }
  };

  const toggle = (setter: React.Dispatch<React.SetStateAction<boolean[]>>, index: number) =>
    setter((current) => current.map((value, i) => (i === index ? !value : value)));

  return (
    <Card className="flex flex-col gap-4 p-4 sm:p-5" aria-labelledby="import-session-heading">
      <div className="flex items-start justify-between gap-3">
        <div className="space-y-1">
          <h3 id="import-session-heading" className="font-display text-lg font-bold text-ink">
            {courseId ? "Import a lesson" : "Add from a link, file or text"}
          </h3>
          <p className="text-sm text-ink-muted">
            {preview
              ? "Pick what to learn. Words you already have are marked and won't be added twice."
              : "Add your class slides, a PDF, a photo or any page that explains English. We pull out the words and grammar, and you choose what to keep."}
          </p>
        </div>
        {onClose ? (
          <Button
            variant="ghost"
            size="icon"
            aria-label="Close import"
            onClick={onClose}
            disabled={saving}
          >
            <X className="size-4" aria-hidden="true" />
          </Button>
        ) : null}
      </div>

      {!preview ? (
        <form onSubmit={readSlides} className="flex flex-col gap-3">
          <div role="tablist" aria-label="Lesson source" className="flex flex-wrap gap-2">
            {(
              [
                { id: "link", label: "Link", Icon: Link2 },
                { id: "file", label: "File", Icon: Upload },
                { id: "text", label: "Text", Icon: FileText },
              ] as const
            ).map(({ id, label, Icon }) => (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={source === id}
                onClick={() => {
                  setSource(id);
                  setError(null);
                }}
                className={cn(
                    "inline-flex min-h-11 items-center gap-2 rounded-full border px-4 text-sm font-medium transition-colors",
                  source === id
                    ? "border-primary bg-primary-soft text-primary"
                    : "border-border text-ink-muted hover:text-ink",
                )}
              >
                <Icon className="size-4" aria-hidden="true" />
                {label}
              </button>
            ))}
          </div>

          {source === "link" ? (
            <>
              <label className="sr-only" htmlFor="import-link">
                Link to the lesson
              </label>
              <Input
                id="import-link"
                type="url"
                inputMode="url"
                value={link}
                onChange={(e) => setLink(e.target.value)}
                placeholder="https://… (slides, a PDF, or a page that explains it)"
                readOnly={reading}
              />
              <p className="text-xs text-ink-muted">
                Gamma, Genially, a PDF link or any website. If a page needs a login, upload the
                file or paste the text instead.
              </p>
            </>
          ) : source === "file" ? (
            <>
              <label
                htmlFor="import-file"
                className={cn(
                  "flex min-h-28 cursor-pointer flex-col items-center justify-center gap-1 rounded-2xl border border-dashed border-border-strong px-4 py-5 text-center transition-colors hover:bg-surface-muted",
                  reading && "pointer-events-none opacity-60",
                )}
              >
                <Upload className="size-5 text-primary" aria-hidden="true" />
                <span className="text-sm font-semibold text-ink">
                  {file ? file.name : "Choose a PDF or a photo"}
                </span>
                <span className="text-xs text-ink-muted">
                  {file
                    ? `${file.size < 1024 * 1024 ? `${Math.max(1, Math.round(file.size / 1024))} KB` : `${(file.size / 1024 / 1024).toFixed(1)} MB`} · tap to change`
                    : `Slides, a worksheet or a photo of the board · up to ${MAX_UPLOAD_MB} MB`}
                </span>
              </label>
              <input
                id="import-file"
                type="file"
                accept="application/pdf,image/png,image/jpeg,image/webp"
                className="sr-only"
                disabled={reading}
                onChange={(e) => pickFile(e.target.files?.[0] ?? null)}
              />
            </>
          ) : (
            <>
              <label className="sr-only" htmlFor="import-text">
                Lesson text
              </label>
              <Textarea
                id="import-text"
                value={text}
                onChange={(e) => setText(e.target.value)}
                rows={6}
                dir="auto"
                readOnly={reading}
                placeholder="Open the slides or page, select everything (Ctrl/⌘ + A), copy, and paste here."
              />
            </>
          )}

          {error ? (
            <p role="alert" className="rounded-xl bg-danger-soft px-3 py-2 text-sm text-danger">
              {error}
            </p>
          ) : null}

          <Button type="submit" disabled={!canRead || reading} className="w-fit gap-2">
            {reading ? (
              <Loader2 className="size-4 animate-spin" aria-hidden="true" />
            ) : (
              <Sparkles className="size-4" aria-hidden="true" />
            )}
            {reading ? "Reading…" : "Find words and grammar"}
          </Button>
          {reading ? (
            <p className="text-xs text-ink-muted" aria-live="polite">
              This can take up to a minute.
            </p>
          ) : null}
        </form>
      ) : (
        <div className="flex flex-col gap-4">
          {!courseId ? (
            <div className="flex flex-col gap-1.5">
              <label htmlFor="import-destination" className="text-sm font-semibold text-ink">
                Save to
              </label>
              <select
                id="import-destination"
                value={destination}
                onChange={(e) => setDestination(e.target.value)}
                disabled={saving || failed !== null}
                className="min-h-11 rounded-xl border border-border-strong bg-surface px-3 text-sm text-ink"
              >
                <option value="review">My Review (no course)</option>
                {courses.map((course) => (
                  <option key={course.id} value={course.id}>
                    New lesson in {course.title}
                  </option>
                ))}
              </select>
            </div>
          ) : null}

          {toCourse ? (
            <div className="flex flex-col gap-1.5">
              <label htmlFor="import-title" className="text-sm font-semibold text-ink">
                Lesson name
              </label>
              <Input
                id="import-title"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                maxLength={160}
                placeholder="Session 7: Life experiences"
                readOnly={saving || savedLessonId !== null}
              />
            </div>
          ) : null}

          {failed ? (
            <div role="alert" className="flex flex-col gap-2 rounded-xl bg-danger-soft p-3 text-sm text-ink">
              <p className="font-semibold text-danger">
                {savedLessonId ? "The lesson is saved, but " : ""}
                {pluralize(failed.words.length + failed.grammar.length, "item")} didn&apos;t save:
              </p>
              <EnText as="p" className="text-ink">
                {[...failed.words.map((w) => w.term), ...failed.grammar.map((g) => g.title)].join(", ")}
              </EnText>
              <p className="text-ink-muted">
                {savedLessonId ? "Try again to add them to the same lesson." : "Try again to save them."}
              </p>
            </div>
          ) : null}

          {!failed && preview.words.length > 0 ? (
            <section className="flex flex-col gap-2" aria-labelledby="import-words-heading">
              <div className="flex items-center justify-between gap-2">
                <h4 id="import-words-heading" className="text-sm font-semibold text-ink">
                  Words ({wordCount}/{preview.words.length})
                </h4>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => setKeptWords(preview.words.map(() => wordCount === 0))}
                  disabled={saving}
                >
                  {wordCount === 0 ? "Keep all" : "Clear all"}
                </Button>
              </div>
              <ul className="flex flex-col gap-2">
                {preview.words.map((word, index) => (
                  <CheckRow
                    key={word.term}
                    checked={(keptWords[index] ?? false) && (toCourse || !word.existingId)}
                    onToggle={() => toggle(setKeptWords, index)}
                    disabled={saving || (!toCourse && Boolean(word.existingId))}
                    label={`Keep ${word.term}`}
                  >
                    <StatusBadge status={word.status} existing={word.existingTerm} />
                    <EnText as="span" className="block font-semibold text-ink">
                      {word.term}
                    </EnText>
                    {word.meaningAr ? (
                      <ArText as="span" className="block text-sm text-ink">
                        {word.meaningAr}
                      </ArText>
                    ) : null}
                    {word.exampleEn ? (
                      <EnText as="span" className="block text-xs italic text-ink-muted">
                        {word.exampleEn}
                      </EnText>
                    ) : null}
                  </CheckRow>
                ))}
              </ul>
            </section>
          ) : null}

          {!failed && preview.grammar.length > 0 ? (
            <section className="flex flex-col gap-2" aria-labelledby="import-grammar-heading">
              <h4 id="import-grammar-heading" className="text-sm font-semibold text-ink">
                Grammar ({grammarCount}/{preview.grammar.length})
              </h4>
              <ul className="flex flex-col gap-2">
                {preview.grammar.map((rule, index) => (
                  <CheckRow
                    key={`${rule.title}-${index}`}
                    checked={(keptGrammar[index] ?? false) && (toCourse || !rule.existingId)}
                    onToggle={() => toggle(setKeptGrammar, index)}
                    disabled={saving || (!toCourse && Boolean(rule.existingId))}
                    label={`Keep ${rule.title}`}
                  >
                    <StatusBadge status={rule.status} existing={rule.existingTitle} />
                    <EnText as="span" className="block font-semibold text-ink">
                      {rule.title}
                    </EnText>
                    <ArText as="span" className="block whitespace-pre-line text-sm text-ink">
                      {rule.explanationAr}
                    </ArText>
                    {rule.examples.length > 0 ? (
                      <span className="mt-1 block space-y-0.5">
                        {rule.examples.map((example) => (
                          <EnText
                            key={example}
                            as="span"
                            className="block text-xs italic text-ink-muted"
                          >
                            {example}
                          </EnText>
                        ))}
                      </span>
                    ) : null}
                  </CheckRow>
                ))}
              </ul>
            </section>
          ) : null}

          <div className="sticky bottom-[calc(4.75rem+env(safe-area-inset-bottom,0px))] z-10 -mx-4 -mb-4 flex items-center gap-2 rounded-b-2xl border-t border-border bg-surface/95 px-4 py-3 backdrop-blur sm:-mx-5 sm:-mb-5 sm:px-5 pe-20 md:bottom-0 md:pe-5">
            <Button
              onClick={() => void save()}
              disabled={saving || (toCourse && !title.trim()) || (!failed && wordCount + grammarCount === 0)}
              className="gap-2"
            >
              {saving ? <Loader2 className="size-4 animate-spin" aria-hidden="true" /> : null}
              {saving
                ? "Saving…"
                : failed
                  ? "Try again"
                  : `Save ${pluralize(wordCount, "word")} and ${pluralize(grammarCount, "rule")}`}
            </Button>
            {failed && savedLessonId ? (
              <Button
                variant="ghost"
                size="sm"
                onClick={() => router.push(`/lessons/${savedLessonId}`)}
                disabled={saving}
              >
                Open lesson
              </Button>
            ) : (
              <Button
                variant="ghost"
                size="sm"
                onClick={() => {
                  // Back starts a new import: drop any retry left from this preview.
                  setPreview(null);
                  setError(null);
                  setFailed(null);
                  setSavedLessonId(null);
                }}
                disabled={saving}
              >
                Back
              </Button>
            )}
          </div>
        </div>
      )}
    </Card>
  );
}
