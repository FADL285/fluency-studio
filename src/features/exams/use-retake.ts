import * as React from "react";
import { announceCourseChange, courseRequest } from "@/features/courses/api";
import type { RetakeAnswer } from "@/lib/exams/schemas";

/** Longer than this between two answers is a break, not the exam. */
const MAX_ANSWER_MS = 5 * 60_000;

interface Draft {
  id: string;
  answers: RetakeAnswer[];
  activeMs: number;
  /** Set once it was sent. The server may have it, so from then on it is only sent again as it is. */
  submitted?: boolean;
}

const draftKey = (examId: string) => `exam-retake:${examId}`;
const newDraft = (): Draft => ({ id: crypto.randomUUID(), answers: [], activeMs: 0 });

function readDraft(examId: string): Draft {
  try {
    const saved = JSON.parse(sessionStorage.getItem(draftKey(examId)) ?? "null") as Draft | null;
    if (saved?.id && Array.isArray(saved.answers)) return saved;
  } catch {
    // No storage, or a broken copy: start again.
  }
  return newDraft();
}

/** The answers of a retake, kept in this tab until they are saved, so a refresh loses none. */
export function useRetake(examId: string) {
  const [draft, setDraft] = React.useState(() => readDraft(examId));
  const [saveState, setSaveState] = React.useState<"answering" | "saving" | "failed" | "saved">("answering");
  const lastRef = React.useRef<number | null>(null);

  React.useEffect(() => {
    lastRef.current = Date.now();
  }, []);

  const keep = (next: Draft) => {
    setDraft(next);
    try {
      sessionStorage.setItem(draftKey(examId), JSON.stringify(next));
    } catch {
      // Without storage only a refresh loses the answers.
    }
  };

  const addAnswer = (answer: RetakeAnswer) => {
    const now = Date.now();
    keep({
      ...draft,
      answers: [...draft.answers.filter(({ question }) => question !== answer.question), answer],
      activeMs: draft.activeMs + Math.min(MAX_ANSWER_MS, now - (lastRef.current ?? now)),
    });
    lastRef.current = now;
  };

  const save = async () => {
    setSaveState("saving");
    keep({ ...draft, submitted: true });
    try {
      await courseRequest(`/api/exams/${examId}/retakes`, {
        method: "POST",
        body: { id: draft.id, durationSec: Math.round(draft.activeMs / 1000), answers: draft.answers },
      });
      try {
        sessionStorage.removeItem(draftKey(examId));
      } catch {
        // Nothing was stored.
      }
      setSaveState("saved");
      announceCourseChange();
    } catch {
      setSaveState("failed");
    }
  };

  return { answers: draft.answers, submitted: draft.submitted === true, addAnswer, save, saveState };
}
