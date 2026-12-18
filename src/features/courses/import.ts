import { htmlToText, isAllowedPresentationUrl } from "@/lib/courses/extract";
import type {
  AddWordsResult,
  ImportedGrammar,
  ImportedWord,
  SessionImportResult,
} from "@/lib/courses/types";
import {
  CourseNotFoundError,
  addGrammarToLessonForUser,
  addWordsToLessonForUser,
  createLessonForUser,
  findLesson,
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
 * Saves the words and grammar the learner kept from the preview. Creates the
 * session as a new lesson, or, on a retry, adds to the lesson already created.
 */
export async function importSessionForUser(
  userId: string,
  courseId: string,
  input: {
    title: string;
    lessonId?: string;
    words: ImportedWord[];
    grammar: ImportedGrammar[];
  },
): Promise<SessionImportResult> {
  let lessonId: string;
  if (input.lessonId) {
    const existing = await findLesson(userId, input.lessonId);
    if (existing.courseId !== courseId) throw new CourseNotFoundError("lesson");
    lessonId = existing.id;
  } else {
    lessonId = (await createLessonForUser(userId, courseId, input.title)).id;
  }

  // From here on the lesson exists: report failures per item with its id, never throw,
  // so a retry goes into the same lesson instead of creating another one.
  let words: AddWordsResult = { added: 0, alreadySaved: 0, failed: [] };
  if (input.words.length) {
    try {
      words = await addWordsToLessonForUser(
        userId,
        lessonId,
        input.words.map((word) => ({
          term: word.term,
          ...(word.meaningAr ? { meaning: word.meaningAr } : {}),
          ...(word.exampleEn ? { example: word.exampleEn } : {}),
        })),
      );
    } catch {
      const terms = input.words.map((word) => word.term);
      words = { added: 0, alreadySaved: 0, failed: terms, failedTerms: terms };
    }
  }
  // Match on exact terms: "check" must not be retried because "check - in" failed.
  const failedTermSet = new Set(words.failedTerms ?? []);
  const failedWords = input.words.filter((word) => failedTermSet.has(word.term));

  let grammarAdded = 0;
  const failedGrammar: ImportedGrammar[] = [];
  for (const rule of input.grammar) {
    try {
      await addGrammarToLessonForUser(userId, lessonId, {
        title: rule.title,
        explanation: rule.explanationAr,
        examples: rule.examples,
      });
      grammarAdded += 1;
    } catch {
      failedGrammar.push(rule);
    }
  }

  return {
    lessonId,
    wordsAdded: words.added,
    wordsAlreadySaved: words.alreadySaved,
    grammarAdded,
    failedWords,
    failedGrammar,
  };
}
