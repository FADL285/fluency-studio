import { lookup } from "node:dns/promises";
import {
  type ImportFileType,
  htmlToText,
  isImportFileType,
  isPrivateAddress,
  isPublicWebUrl,
} from "@/lib/courses/extract";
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

const FETCH_TIMEOUT_MS = 15_000;
const MAX_PAGE_BYTES = 5_000_000;
/** PDFs are sent to the AI whole; keep them within its inline document limit. */
export const MAX_DOCUMENT_BYTES = 15_000_000;
const MAX_REDIRECTS = 4;
const MIN_USEFUL_TEXT = 80;

/** What the AI reads: plain text, or a PDF / image it reads itself. */
export type ImportSource =
  | { kind: "text"; text: string }
  | { kind: "file"; mimeType: ImportFileType; base64: string };

async function readCapped(response: Response, maxBytes: number): Promise<Buffer | null> {
  if (!response.body) return Buffer.alloc(0);
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > maxBytes) {
      await reader.cancel();
      return null;
    }
    chunks.push(value);
  }
  return Buffer.concat(chunks);
}

/** Refuses hosts that resolve to a private or local address (protects internal services). */
async function assertPublicHost(url: string): Promise<void> {
  const { hostname } = new URL(url);
  let addresses: { address: string }[];
  try {
    addresses = await lookup(hostname, { all: true, verbatim: true });
  } catch {
    throw new SlideImportError("Couldn't find that website. Check the link.", 400);
  }
  if (addresses.length === 0 || addresses.some((entry) => isPrivateAddress(entry.address))) {
    throw new SlideImportError("That link isn't a public website.", 400);
  }
}

function sniffFileType(contentType: string, bytes: Buffer): ImportFileType | null {
  const type = contentType.split(";")[0].trim().toLowerCase();
  if (isImportFileType(type)) return type;
  if (bytes.subarray(0, 5).toString("latin1") === "%PDF-") return "application/pdf";
  return null;
}

/**
 * Downloads any public web page or file and returns what the AI should read:
 * the page's text, or the PDF / image itself. Every redirect hop is checked.
 */
export async function fetchImportSource(link: string): Promise<ImportSource> {
  let url = link.trim();
  if (!isPublicWebUrl(url)) {
    throw new SlideImportError("Paste a full web link (https://…), upload a file, or paste the text.");
  }

  for (let hop = 0; hop <= MAX_REDIRECTS; hop += 1) {
    await assertPublicHost(url);
    let response: Response;
    try {
      response = await fetch(url, {
        redirect: "manual",
        signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
        headers: {
          Accept: "text/html,application/xhtml+xml,application/pdf,image/*;q=0.8,*/*;q=0.5",
          "User-Agent": "FluencyStudio/1.0 (lesson import)",
        },
      });
    } catch {
      throw new SlideImportError("Couldn't open that link. Check it, or paste the text instead.", 502);
    }

    if (response.status >= 300 && response.status < 400) {
      const next = response.headers.get("location");
      const resolved = next ? new URL(next, url).toString() : "";
      if (!resolved || !isPublicWebUrl(resolved)) {
        throw new SlideImportError("That link redirects somewhere we can't open. Paste the text instead.");
      }
      url = resolved;
      continue;
    }
    if (!response.ok) {
      throw new SlideImportError(
        "The page didn't open (it may be private or need a login). Download it and upload the file, or paste the text.",
        502,
      );
    }

    const contentType = response.headers.get("content-type") ?? "";
    const looksLikeFile = !/text\/|html|xml|json/i.test(contentType);
    const bytes = await readCapped(response, looksLikeFile ? MAX_DOCUMENT_BYTES : MAX_PAGE_BYTES);
    if (!bytes) {
      throw new SlideImportError("That file is too big to read. Upload a smaller part, or paste the text.", 413);
    }

    const fileType = sniffFileType(contentType, bytes);
    if (fileType) return { kind: "file", mimeType: fileType, base64: bytes.toString("base64") };
    if (looksLikeFile && contentType) {
      throw new SlideImportError("We can read web pages, PDFs and images. Paste the text for other files.", 415);
    }

    const text = htmlToText(new TextDecoder().decode(bytes));
    if (text.length < MIN_USEFUL_TEXT) {
      throw new SlideImportError(
        "Couldn't read text from that page. Open it, copy everything, and paste it here.",
        422,
      );
    }
    return { kind: "text", text };
  }
  throw new SlideImportError("Too many redirects. Paste the text instead.");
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
