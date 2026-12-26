"use client";

import * as React from "react";
import { announceCourseChange, courseRequest } from "@/features/courses/api";
import { buildLessonQuiz, type QuizQuestion } from "@/lib/courses/quiz";
import type { LessonDetailDto, QuizItem } from "@/lib/courses/types";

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

/** One quiz on a lesson, saved by itself when the last question is right. */
export function useLessonQuiz(lesson: LessonDetailDto) {
  const [state, dispatch] = React.useReducer(reduce, lesson, newQuiz);
  const [saveError, setSaveError] = React.useState<string | null>(null);
  const { id, total, missed, startedAt } = state;
  const lessonId = lesson.lesson.id;

  const save = React.useCallback(async () => {
    setSaveError(null);
    try {
      await courseRequest(`/api/lessons/${lessonId}/quiz`, {
        method: "POST",
        body: {
          id,
          correct: total - missed.length,
          total,
          missed: missed.map(({ item }): QuizItem => item),
          durationSec: Math.round((Date.now() - startedAt) / 1000),
        },
      });
      announceCourseChange();
    } catch (error) {
      setSaveError((error as Error).message);
    }
  }, [id, lessonId, missed, startedAt, total]);

  return {
    question: state.queue[0] ?? null,
    verdict: state.verdict,
    isRetry: missed.includes(state.queue[0]),
    total,
    /** Questions already right. */
    doneCount: total - state.queue.length,
    missed,
    turn: state.turn,
    saveError,
    save,
    answer: (isRight: boolean) => dispatch({ type: "answer", isRight }),
    next: () => {
      const isLast = state.queue.length === 1 && state.verdict === "right";
      dispatch({ type: "next" });
      if (isLast) void save();
    },
    restart: () => {
      setSaveError(null);
      dispatch({ type: "restart", quiz: newQuiz(lesson) });
    },
  };
}
