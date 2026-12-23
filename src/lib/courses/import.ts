import "server-only";
import { lookup } from "node:dns/promises";
import { isIP, type LookupFunction } from "node:net";
import { Agent } from "undici";
import {
  type ImportFileType,
  htmlToText,
  isImportFileType,
  isPrivateAddress,
  isPublicWebUrl,
} from "@/lib/courses/extract";
import type {
  AddWordsResult,
  ImportDestination,
  ImportItemStatus,
  ImportedGrammar,
  ImportedWord,
  SessionImportPreview,
  SessionImportResult,
} from "@/lib/courses/types";
import { loadUserVaultSnapshot } from "@/lib/capture/capture-service";
import {
  CourseNotFoundError,
  addGrammarForUser,
  addWordsForUser,
  createLessonForUser,
  findLesson,
  linkExistingItemsToLesson,
} from "@/lib/courses/store";
import { mapWithConcurrency } from "@/lib/concurrency";
import { isSameGrammarTopic, isSameTerm } from "@/lib/courses/dedup";
import { normalizeLemma } from "@/lib/fsrs/dedup";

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
const MAX_DOCUMENT_BYTES = 15_000_000;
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

/** The hostname as DNS and the IP checks expect it: "[2606:4700::1111]" -> "2606:4700::1111". */
function bareHostname(url: string): string {
  return new URL(url).hostname.replace(/^\[(.*)\]$/, "$1");
}

/** Rejects when `signal` aborts first, so a slow DNS answer can't outlast the link's budget. */
function beforeDeadline<T>(work: Promise<T>, signal?: AbortSignal): Promise<T> {
  if (!signal) return work;
  if (signal.aborted) return Promise.reject(new SlideImportError("That link took too long to open. Paste the text instead.", 504));
  return new Promise<T>((resolve, reject) => {
    const onAbort = () => reject(new SlideImportError("That link took too long to open. Paste the text instead.", 504));
    signal.addEventListener("abort", onAbort, { once: true });
    work.then(
      (value) => {
        signal.removeEventListener("abort", onAbort);
        resolve(value);
      },
      (error) => {
        signal.removeEventListener("abort", onAbort);
        reject(error);
      },
    );
  });
}

async function publicAddresses(
  hostname: string,
  signal?: AbortSignal,
): Promise<{ address: string; family: number }[]> {
  if (isIP(hostname)) {
    if (isPrivateAddress(hostname)) throw new SlideImportError("That link isn't a public website.", 400);
    return [{ address: hostname, family: isIP(hostname) }];
  }
  let addresses: { address: string; family: number }[];
  try {
    addresses = await beforeDeadline(lookup(hostname, { all: true, verbatim: true }), signal);
  } catch (error) {
    if (error instanceof SlideImportError) throw error;
    throw new SlideImportError("Couldn't find that website. Check the link.", 400);
  }
  if (addresses.length === 0 || addresses.some((entry) => isPrivateAddress(entry.address))) {
    throw new SlideImportError("That link isn't a public website.", 400);
  }
  return addresses;
}

/** Refuses hosts that resolve to a private or local address (protects internal services). */
async function assertPublicHost(url: string, signal?: AbortSignal): Promise<void> {
  await publicAddresses(bareHostname(url), signal);
}

/**
 * Resolves again when the socket opens and connects only to an address that
 * passed the check, so a DNS answer that changes after assertPublicHost
 * (DNS rebinding) can't reach an internal service. TLS still uses the hostname.
 */
const checkedLookup: LookupFunction = (hostname, options, callback) => {
  publicAddresses(hostname.replace(/^\[(.*)\]$/, "$1")).then(
    (addresses) => {
      if (options.all) callback(null, addresses);
      else callback(null, addresses[0]!.address, addresses[0]!.family);
    },
    (error: Error) => callback(Object.assign(error, { code: "ENOTFOUND" }), "", 0),
  );
};

let publicOnlyAgent: Agent | null = null;
function publicOnlyDispatcher(): Agent {
  publicOnlyAgent ??= new Agent({ connect: { lookup: checkedLookup } });
  return publicOnlyAgent;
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

  // One budget for the whole link, redirects and download included, so the
  // route answers well inside its 60s limit even with the AI call after it.
  const budget = AbortSignal.timeout(FETCH_TIMEOUT_MS);
  for (let hop = 0; hop <= MAX_REDIRECTS; hop += 1) {
    await assertPublicHost(url, budget);
    let response: Response;
    try {
      const init: RequestInit & { dispatcher?: Agent } = {
        redirect: "manual",
        signal: budget,
        // Node's fetch accepts an undici dispatcher; it re-checks DNS on connect.
        dispatcher: publicOnlyDispatcher(),
        headers: {
          Accept: "text/html,application/xhtml+xml,application/pdf,image/*;q=0.8,*/*;q=0.5",
          "User-Agent": "FluencyStudio/1.0 (lesson import)",
        },
      };
      response = await fetch(url, init);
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
    let bytes: Buffer | null;
    try {
      bytes = await readCapped(response, looksLikeFile ? MAX_DOCUMENT_BYTES : MAX_PAGE_BYTES);
    } catch {
      throw new SlideImportError("That page took too long to download. Paste the text instead.", 504);
    }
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

/** A card remembered for this long counts as known, so its word starts unticked. */
const KNOWN_INTERVAL_DAYS = 21;

/**
 * Marks each word and rule in a preview against what the learner already has:
 * "new", "saved" (already in review, maybe in another form) or "known"
 * (remembered for three weeks or more). Matching is by loose key, so
 * "worried about" finds "worry about" and "First conditional" finds
 * "The first conditional".
 */
export async function annotatePreview(
  userId: string,
  preview: SessionImportPreview,
): Promise<SessionImportPreview> {
  const { vocab, grammar, cards } = await loadUserVaultSnapshot(userId);
  const ownCards = new Map(
    cards.filter((card) => card.userId === userId).map((card) => [`${card.itemType}:${card.itemId}`, card]),
  );
  const statusOf = (itemType: "vocab" | "grammar", id: string): ImportItemStatus => {
    const card = ownCards.get(`${itemType}:${id}`);
    return card && card.state === 2 && card.scheduledDays >= KNOWN_INTERVAL_DAYS ? "known" : "saved";
  };

  const ownVocab = vocab.filter((item) => ownCards.has(`vocab:${item.id}`));
  const exactVocab = (term: string) => {
    const lemma = normalizeLemma(term);
    return ownVocab.find((item) => normalizeLemma(item.term) === lemma);
  };
  const ownGrammar = grammar.filter((note) => ownCards.has(`grammar:${note.id}`));

  return {
    ...preview,
    words: preview.words.map((word) => {
      const match = exactVocab(word.term);
      if (match) {
        return {
          ...word,
          status: statusOf("vocab", match.id),
          existingId: match.id,
          ...(match.term.toLowerCase() !== word.term.toLowerCase() ? { existingTerm: match.term } : {}),
        };
      }
      // Suffix rules can't tell "scared" (its own word) from "worried" (worry):
      // show the look-alike but leave the choice to the learner, with no ID attached.
      const similar = ownVocab.find((item) => isSameTerm(item.term, word.term));
      return similar ? { ...word, status: "similar", existingTerm: similar.term } : { ...word, status: "new" };
    }),
    grammar: preview.grammar.map((rule) => {
      const match = ownGrammar.find((note) => isSameGrammarTopic(note.title, rule.title));
      if (!match) return { ...rule, status: "new" };
      return {
        ...rule,
        status: statusOf("grammar", match.id),
        existingId: match.id,
        ...(match.title !== rule.title ? { existingTitle: match.title } : {}),
      };
    }),
  };
}

/** Fills in existingId for rules the learner already has (same topic, own card). */
async function markExistingGrammar(userId: string, rules: ImportedGrammar[]): Promise<ImportedGrammar[]> {
  if (!rules.some((rule) => !rule.existingId)) return rules;
  const snapshot = await loadUserVaultSnapshot(userId).catch(() => null);
  if (!snapshot) return rules;
  const owned = new Set(
    snapshot.cards.filter((card) => card.userId === userId && card.itemType === "grammar").map((card) => card.itemId),
  );
  const ownGrammar = snapshot.grammar.filter((note) => owned.has(note.id));
  return rules.map((rule) => {
    if (rule.existingId) return rule;
    const match = ownGrammar.find((note) => isSameGrammarTopic(note.title, rule.title));
    return match ? { ...rule, existingId: match.id, status: "saved" as const } : rule;
  });
}

/** Saves a course session; kept for the course page and its tests. */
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
  return importForUser(userId, {
    title: input.title,
    destination: { type: "course", courseId, lessonId: input.lessonId },
    words: input.words,
    grammar: input.grammar,
  });
}

/**
 * Saves what the learner kept from a preview. New items get review cards.
 * Items they already have are never duplicated: in a course they are linked to
 * the lesson, and straight into review they are skipped. A course import
 * creates the lesson, or on a retry adds to the one already created.
 */
export async function importForUser(
  userId: string,
  input: {
    title: string;
    destination: ImportDestination;
    sourceUrl?: string;
    words: ImportedWord[];
    grammar: ImportedGrammar[];
  },
  options: {
    /** Gets the ids of what was saved, for the route to pass to `indexImportedItems`. */
    onSaved?: (ids: { vocabIds: string[]; grammarIds: string[] }) => void;
    /**
     * For callers that repeat a save, or send it several times at once: an item that another
     * save got to first is linked, never duplicated or counted as a struggle.
     */
    repeatable?: boolean;
  } = {},
): Promise<SessionImportResult> {
  const { destination } = input;
  let lessonId: string | null = null;
  if (destination.type === "course") {
    if (destination.lessonId) {
      const existing = await findLesson(userId, destination.lessonId);
      if (existing.courseId !== destination.courseId) throw new CourseNotFoundError("lesson");
      lessonId = existing.id;
    } else {
      lessonId = (await createLessonForUser(userId, destination.courseId, input.title)).id;
    }
  }

  // The preview may be stale (another tab saved the same rule since): check
  // grammar again against what the learner has now, so no second card is made.
  const grammarInput = await markExistingGrammar(userId, input.grammar);

  const existingWords = input.words.filter((word) => word.existingId);
  const existingGrammar = grammarInput.filter((rule) => rule.existingId);
  const newWords = input.words.filter((word) => !word.existingId);
  const newGrammar = grammarInput.filter((rule) => !rule.existingId);

  // From here on a lesson may exist: report failures per item, never throw,
  // so a retry goes into the same lesson instead of creating another one.
  let linked = 0;
  const failedWords: ImportedWord[] = [];
  const failedGrammar: ImportedGrammar[] = [];
  if (lessonId && existingWords.length + existingGrammar.length > 0) {
    const key = (itemType: string, itemId: string) => `${itemType}:${itemId}`;
    let outcome: Awaited<ReturnType<typeof linkExistingItemsToLesson>>;
    try {
      outcome = await linkExistingItemsToLesson(userId, lessonId, [
        ...existingWords.map((w) => ({ itemType: "vocab" as const, itemId: w.existingId! })),
        ...existingGrammar.map((g) => ({ itemType: "grammar" as const, itemId: g.existingId! })),
      ]);
    } catch {
      outcome = {
        linked: [],
        missing: [],
        failed: [
          ...existingWords.map((w) => ({ itemType: "vocab" as const, itemId: w.existingId! })),
          ...existingGrammar.map((g) => ({ itemType: "grammar" as const, itemId: g.existingId! })),
        ],
      };
    }
    linked = outcome.linked.length;
    const missing = new Set(outcome.missing.map((i) => key(i.itemType, i.itemId)));
    const failed = new Set(outcome.failed.map((i) => key(i.itemType, i.itemId)));
    for (const word of existingWords) {
      const k = key("vocab", word.existingId!);
      if (failed.has(k)) failedWords.push(word);
      // Gone since the preview: save it as a new word instead.
      else if (missing.has(k)) newWords.push({ ...word, existingId: undefined, status: "new" });
    }
    for (const rule of existingGrammar) {
      const k = key("grammar", rule.existingId!);
      if (failed.has(k)) failedGrammar.push(rule);
      else if (missing.has(k)) newGrammar.push({ ...rule, existingId: undefined, status: "new" });
    }
  }

  const vocabIds: string[] = [];
  const grammarIds: string[] = [];
  let words: AddWordsResult = { added: 0, alreadySaved: 0, failed: [] };
  if (newWords.length) {
    try {
      words = await addWordsForUser(
        userId,
        lessonId,
        newWords.map((word) => ({
          term: word.term,
          ...(word.meaningAr ? { meaning: word.meaningAr } : {}),
          ...(word.exampleEn ? { example: word.exampleEn } : {}),
          ipa: word.ipa,
          cefrLevel: word.cefrLevel,
        })),
        {
          sourceUrl: input.sourceUrl,
          tags: lessonId ? [] : [input.title].filter(Boolean),
          repeatable: options.repeatable,
          onSavedWithoutDetails: (ids) => vocabIds.push(...ids),
        },
      );
    } catch {
      const terms = newWords.map((word) => word.term);
      words = { added: 0, alreadySaved: 0, failed: terms, failedTerms: terms };
    }
  }
  // Match on exact terms: "check" must not be retried because "check - in" failed.
  const failedTermSet = new Set(words.failedTerms ?? []);
  failedWords.push(...newWords.filter((word) => failedTermSet.has(word.term)));

  let grammarAdded = 0;
  let grammarAlreadySaved = 0;
  await mapWithConcurrency(newGrammar, 4, async (rule) => {
    try {
      const { note, created } = await addGrammarForUser(
        userId,
        lessonId,
        { title: rule.title, explanation: rule.explanationAr, examples: rule.examples },
        { skipEmbedding: true, repeatable: options.repeatable },
      );
      if (created) {
        grammarIds.push(note.id);
        grammarAdded += 1;
      } else grammarAlreadySaved += 1;
    } catch {
      failedGrammar.push(rule);
    }
  });
  if (vocabIds.length + grammarIds.length > 0) options.onSaved?.({ vocabIds, grammarIds });

  return {
    lessonId,
    linked: linked + (lessonId ? grammarAlreadySaved : 0),
    wordsAdded: words.added,
    wordsAlreadySaved: words.alreadySaved,
    grammarAdded,
    skipped: lessonId ? 0 : existingWords.length + existingGrammar.length + grammarAlreadySaved,
    failedWords,
    failedGrammar,
  };
}
