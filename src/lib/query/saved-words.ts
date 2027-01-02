"use client";

import * as React from "react";
import { normalizeLemma, type IncomingVocabPayload } from "@/lib/fsrs/dedup";
import type { CaptureResponse } from "@/lib/types/domain";
import { fetchJson } from "./fetch-json";
import { queryKeys } from "./keys";
import { useStudyQuery } from "./use-study-query";

/** A word to save. Without a meaning, the server asks the AI for one. */
export type NewWord = Omit<IncomingVocabPayload, "id" | "typedTerm" | "primaryMeaningAr"> & {
  primaryMeaningAr?: string;
};

/**
 * Saves a word from any screen and tells the rest of the app, so Today and Review count it at once.
 * With `repeatable`, a word that is saved already keeps its review date. Throws an Error with a message to show.
 */
export async function saveWordToReview(
  word: NewWord,
  { repeatable = false }: { repeatable?: boolean } = {},
): Promise<CaptureResponse> {
  let response: Response;
  try {
    response = await fetch("/api/vocab", {
      method: "POST",
      // Long enough for the AI to write a missing meaning, so a stalled request can be tried again.
      signal: AbortSignal.timeout(45_000),
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ...word, repeatable }),
    });
  } catch {
    throw new Error("No connection. Try again.");
  }
  const body = (await response.json().catch(() => null)) as CaptureResponse | { error?: string } | null;
  if (!response.ok || !body || !("item" in body)) {
    throw new Error((body && "error" in body && body.error) || "Could not add this to your review.");
  }
  window.dispatchEvent(new CustomEvent("fluency:vocab-updated"));
  return body;
}

/**
 * Whether a word is in the learner's vault already, wherever it was saved. Undefined until the list
 * is here. If the list can't load, no word counts as saved, so the learner can still add one.
 */
export function useIsWordSaved(): (term: string) => boolean | undefined {
  const { data, isPending } = useStudyQuery({
    queryKey: queryKeys.savedTerms(),
    queryFn: async ({ signal }) =>
      (
        await fetchJson<{ terms: string[] }>("/api/vocab/terms", {
          signal,
          fallbackMessage: "Could not load your saved words.",
        })
      ).terms,
  });
  return React.useMemo(() => {
    const saved = new Set(data);
    return (term) => (isPending ? undefined : saved.has(normalizeLemma(term)));
  }, [data, isPending]);
}
