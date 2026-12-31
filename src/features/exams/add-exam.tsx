"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Loader2, Upload } from "lucide-react";
import { toast } from "sonner";
import { ArText } from "@/components/layout/bidi-text";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { announceCourseChange, courseRequest, courseUpload } from "@/features/courses/api";
import { ExamBody } from "@/features/exams/exam-body";
import type { CourseSummaryDto } from "@/lib/courses/types";
import type { ExamInput } from "@/lib/exams/schemas";

const MAX_UPLOAD_MB = 4;
/** Shorter than this holds no question with its answer. */
const MIN_TEXT = 40;

/** Paste an exam or upload it, check what the AI found, then save it. */
export function AddExam({ onClose }: { onClose: () => void }) {
  const [text, setText] = React.useState("");
  const [reading, setReading] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [exam, setExam] = React.useState<ExamInput | null>(null);

  const read = async (request: () => Promise<{ exam: ExamInput }>) => {
    setReading(true);
    setError(null);
    try {
      setExam((await request()).exam);
    } catch (cause) {
      setError((cause as Error).message);
    } finally {
      setReading(false);
    }
  };
  const readText = (event: React.FormEvent) => {
    event.preventDefault();
    void read(() => courseRequest("/api/exams/read", { method: "POST", body: { text } }));
  };
  const readFile = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    // Cleared, so choosing the same file again after an error works.
    event.target.value = "";
    if (!file) return;
    if (file.size > MAX_UPLOAD_MB * 1024 * 1024) {
      setError(`That file is bigger than ${MAX_UPLOAD_MB} MB. Upload part of it, or paste the text.`);
      return;
    }
    void read(() => courseUpload("/api/exams/read", file));
  };

  if (exam) return <CheckExam found={exam} onBack={() => setExam(null)} />;

  return (
    <Card className="p-4 sm:p-5">
      <form onSubmit={readText} className="space-y-3">
        <div className="space-y-1">
          <h2 className="font-display text-lg font-bold text-ink">Add an exam</h2>
          <ArText as="p" className="text-sm text-ink-muted">
            الصق الامتحان كله: الأسئلة وإجاباتك، ومعاهم التقييم والإجابات المقترحة لو موجودة.
          </ArText>
        </div>
        <label className="sr-only" htmlFor="exam-text">
          Exam text
        </label>
        <Textarea
          id="exam-text"
          value={text}
          onChange={(event) => setText(event.target.value)}
          readOnly={reading}
          rows={8}
          dir="auto"
          placeholder="Q: How do you handle stress at work? A: …"
        />
        {error ? (
          <p role="alert" className="rounded-xl bg-danger-soft px-3 py-2 text-sm text-danger">
            {error}
          </p>
        ) : null}
        <div className="flex flex-wrap items-center gap-2">
          <Button type="submit" disabled={reading || text.trim().length < MIN_TEXT} className="gap-2">
            {reading ? <Loader2 className="size-4 animate-spin motion-reduce:animate-none" aria-hidden="true" /> : null}
            {reading ? "Reading… up to a minute" : "Read it"}
          </Button>
          <input
            id="exam-file"
            type="file"
            accept="application/pdf,image/png,image/jpeg,image/webp"
            className="peer sr-only"
            disabled={reading}
            onChange={readFile}
          />
          <label
            htmlFor="exam-file"
            className="inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-xl border border-border-strong px-4 text-sm font-semibold text-ink hover:bg-surface-muted peer-focus-visible:ring-2 peer-focus-visible:ring-primary peer-disabled:pointer-events-none peer-disabled:opacity-50"
          >
            <Upload className="size-4" aria-hidden="true" />
            PDF or photo
          </label>
          <Button type="button" variant="ghost" disabled={reading} onClick={onClose}>
            Cancel
          </Button>
        </div>
      </form>
    </Card>
  );
}

/** What the AI found, with the few things it can get wrong open to change. */
function CheckExam({ found, onBack }: { found: ExamInput; onBack: () => void }) {
  const router = useRouter();
  const [title, setTitle] = React.useState(found.title);
  const [takenOn, setTakenOn] = React.useState(found.takenOn);
  const [score, setScore] = React.useState(found.score);
  const [courseId, setCourseId] = React.useState("");
  const [courses, setCourses] = React.useState<CourseSummaryDto[]>([]);
  const [saving, setSaving] = React.useState(false);

  React.useEffect(() => {
    let active = true;
    courseRequest<{ courses: CourseSummaryDto[] }>("/api/courses")
      .then((data) => {
        if (active) setCourses(data.courses);
      })
      // The exam can be saved without a course.
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, []);

  const save = async (event: React.FormEvent) => {
    event.preventDefault();
    setSaving(true);
    try {
      const saved = await courseRequest<{ id: string; alreadySaved: boolean }>("/api/exams", {
        method: "POST",
        body: { ...found, title, takenOn, score, courseId: courseId || null },
      });
      announceCourseChange();
      if (saved.alreadySaved) toast.info("You already have an exam with this name and day. Here it is.");
      router.push(`/exams/${saved.id}`);
    } catch (cause) {
      toast.error((cause as Error).message);
      setSaving(false);
    }
  };

  const field = "flex flex-col gap-1.5 text-sm font-medium text-ink";
  return (
    <div className="space-y-5">
      <Card className="p-4 sm:p-5">
        <form onSubmit={save} className="space-y-3">
          <h2 className="font-display text-lg font-bold text-ink">Is this right?</h2>
          <label className={field}>
            Exam name
            <Input value={title} onChange={(event) => setTitle(event.target.value)} maxLength={160} required />
          </label>
          <div className="grid grid-cols-2 gap-3">
            <label className={field}>
              Day
              <Input type="date" value={takenOn} onChange={(event) => setTakenOn(event.target.value)} required />
            </label>
            <label className={field}>
              Result
              <Input
                value={score}
                onChange={(event) => setScore(event.target.value)}
                maxLength={60}
                placeholder="e.g. 78/100"
              />
            </label>
          </div>
          {courses.length > 0 ? (
            <label className={field}>
              Course
              <select
                value={courseId}
                onChange={(event) => setCourseId(event.target.value)}
                className="min-h-11 rounded-xl border border-border-strong bg-surface px-3 text-sm text-ink"
              >
                <option value="">No course</option>
                {courses.map((course) => (
                  <option key={course.id} value={course.id}>
                    {course.title}
                  </option>
                ))}
              </select>
            </label>
          ) : null}
          <div className="flex gap-2">
            <Button type="submit" disabled={saving || !title.trim()} className="gap-2">
              {saving ? <Loader2 className="size-4 animate-spin motion-reduce:animate-none" aria-hidden="true" /> : null}
              Save exam
            </Button>
            <Button type="button" variant="ghost" disabled={saving} onClick={onBack}>
              Back
            </Button>
          </div>
        </form>
      </Card>
      <ExamBody exam={found} />
    </div>
  );
}
