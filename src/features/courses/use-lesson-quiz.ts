"use client";

import * as React from "react";
import { announceCourseChange, courseRequest } from "@/features/courses/api";
import { buildLessonQuiz, type QuizQuestion } from "@/lib/courses/quiz";
import type { LessonDetailDto, LessonQuizResult, QuizItem } from "@/lib/courses/types";

interface QuizState {
  id: string;
  startedAt: number;
  /** Questions left, the one on screen first. A missed one goes to the back until it is right. */
  queue: QuizQuestion[];
  total: number;
  missed: QuizQuestion[];
  /** The answer just given to the question on screen, or null before one. */
  verdict: "right" | "wrong" | null;
  /** Goes up with each question shown, so one that comes straight back starts empty. */
  turn: number;
}

function newQuiz(lesson: LessonDetailDto): QuizState {
  const queue = buildLessonQuiz(lesson);
  return { id: crypto.randomUUID(), startedAt: Date.now(), queue, total: queue.length, missed: [], verdict: null, turn: 0 };
}

type Action = { type: "answer"; isRight: boolean } | { type: "next" } | { type: "restart"; quiz: QuizState };

function reduce(state: QuizState, action: Action): QuizState {
  if (action.type === "restart") return action.quiz;
  const [current, ...rest] = state.queue;
  if (!current) return state;
  if (action.type === "answer") {
    if (state.verdict) return state;
    const isNewMiss = !action.isRight && !state.missed.includes(current);
    return {
      ...state,
      verdict: action.isRight ? "right" : "wrong",
      missed: isNewMiss ? [...state.missed, current] : state.missed,
    };
  }
  if (!state.verdict) return state;
  return { ...state, queue: state.verdict === "right" ? rest : [...rest, current], verdict: null, turn: state.turn + 1 };
}

/** A finished quiz as it is sent. Trying again sends the same one, so the wait doesn't count as study. */
interface FinishedQuiz extends LessonQuizResult {
  id: string;
  missed: QuizItem[];
  durationSec: number;
  finishedAt: number;
}

/** One quiz on a lesson, saved by itself when the last question is right. */
export function useLessonQuiz(lesson: LessonDetailDto) {
  const [state, dispatch] = React.useReducer(reduce, lesson, newQuiz);
  /** Results that couldn't be saved. They stay when another quiz starts. */
  const [unsaved, setUnsaved] = React.useState<Array<{ result: FinishedQuiz; error: string }>>([]);
  const { id, total, missed, startedAt } = state;
  const lessonId = lesson.lesson.id;

  const save = async (finished: FinishedQuiz) => {
    const { finishedAt, ...result } = finished;
    setUnsaved((current) => current.filter((other) => other.result.id !== result.id));
    try {
      await courseRequest(`/api/lessons/${lessonId}/quiz`, { method: "POST", body: { ...result, finishedAgoMs: Math.max(0, Date.now() - finishedAt) } });
      announceCourseChange();
    } catch (error) {
      setUnsaved((current) => [...current, { result: finished, error: (error as Error).message }]);
    }
  };

  return {
    question: state.queue[0] ?? null,
    verdict: state.verdict,
    isRetry: missed.includes(state.queue[0]),
    total,
    /** Questions already right. */
    doneCount: total - state.queue.length,
    missed,
    turn: state.turn,
    saveError: unsaved.at(-1)?.error ?? null,
    retrySave: () => unsaved.forEach(({ result }) => void save(result)),
    answer: (isRight: boolean) => dispatch({ type: "answer", isRight }),
    next: () => {
      const isLast = state.queue.length === 1 && state.verdict === "right";
      dispatch({ type: "next" });
      if (!isLast) return;
      void save({
        id,
        correct: total - missed.length,
        total,
        missed: missed.map(({ item }) => item),
        durationSec: Math.round((Date.now() - startedAt) / 1000),
        finishedAt: Date.now(),
      });
    },
    restart: () => dispatch({ type: "restart", quiz: newQuiz(lesson) }),
  };
}
