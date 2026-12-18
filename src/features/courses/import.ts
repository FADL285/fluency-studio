import { htmlToText, isAllowedPresentationUrl } from "@/lib/courses/extract";
import type {
  ImportedGrammar,
  ImportedWord,
  SessionImportResult,
} from "@/lib/courses/types";
import {
  addGrammarToLessonForUser,
  addWordsToLessonForUser,
  createLessonForUser,
} from "@/features/courses/store";

/** A problem the learner can fix (bad link, unreadable slides), shown as-is. */
export class SlideImportError extends Error {
  constructor(
    message: string,
    readonly status = 400,
  ) {
    super(message);
    this.name = "SlideImportError";
  }
}

const FETCH_TIMEOUT_MS = 12_000;
const MAX_PAGE_BYTES = 5_000_000;
const MAX_REDIRECTS = 3;
const MIN_USEFUL_TEXT = 80;

async function readCapped(response: Response): Promise<string> {
  if (!response.body) return "";
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > MAX_PAGE_BYTES) {
      await reader.cancel();
      break;
    }
    chunks.push(value);
  }
  return new TextDecoder().decode(Buffer.concat(chunks));
}

/**
 * Downloads a Gamma or Genially presentation and returns its text. Every
 * redirect hop is checked against the same host allowlist.
 */
export async function fetchPresentationText(link: string): Promise<string> {
  let url = link.trim();
  if (!isAllowedPresentationUrl(url)) {
    throw new SlideImportError("Use a Gamma or Genially link (https), or paste the slide text.");
  }

  for (let hop = 0; hop <= MAX_REDIRECTS; hop += 1) {
    let response: Response;
    try {
      response = await fetch(url, {
        redirect: "manual",
        signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
        headers: { Accept: "text/html", "User-Agent": "FluencyStudio/1.0 (slide import)" },
      });
    } catch {
      throw new SlideImportError("Couldn't open that link. Check it, or paste the slide text instead.", 502);
    }

    if (response.status >= 300 && response.status < 400) {
      const next = response.headers.get("location");
      const resolved = next ? new URL(next, url).toString() : "";
      if (!resolved || !isAllowedPresentationUrl(resolved)) {
        throw new SlideImportError("That link points somewhere else. Paste the slide text instead.");
      }
      url = resolved;
      continue;
    }
    if (!response.ok) {
      throw new SlideImportError(
        "The slides didn't open (they may be private). Paste the slide text instead.",
        502,
      );
    }

    const text = htmlToText(await readCapped(response));
    if (text.length < MIN_USEFUL_TEXT) {
      throw new SlideImportError(
        "Couldn't read text from these slides. Open them, copy everything, and paste it here.",
        422,
      );
    }
    return text;
  }
  throw new SlideImportError("Too many redirects. Paste the slide text instead.");
}

/**
 * Creates the session as a lesson in the course and saves the words and
 * grammar the learner kept from the preview.
 */
export async function importSessionForUser(
  userId: string,
  courseId: string,
  input: { title: string; words: ImportedWord[]; grammar: ImportedGrammar[] },
): Promise<SessionImportResult> {
  const lesson = await createLessonForUser(userId, courseId, input.title);

  const words = input.words.length
    ? await addWordsToLessonForUser(
        userId,
        lesson.id,
        input.words.map((word) => ({
          term: word.term,
          ...(word.meaningAr ? { meaning: word.meaningAr } : {}),
          ...(word.exampleEn ? { example: word.exampleEn } : {}),
        })),
      )
    : { added: 0, alreadySaved: 0, failed: [] };

  let grammarAdded = 0;
  const grammarFailed: string[] = [];
  for (const rule of input.grammar) {
    try {
      await addGrammarToLessonForUser(userId, lesson.id, {
        title: rule.title,
        explanation: rule.explanationAr,
        examples: rule.examples,
      });
      grammarAdded += 1;
    } catch {
      grammarFailed.push(rule.title);
    }
  }

  return { lessonId: lesson.id, words, grammarAdded, grammarFailed };
}
