import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import { and, arrayContains, desc, eq, gt, lte } from "drizzle-orm";
import { after, NextResponse } from "next/server";
import { indexImportedItems } from "@/lib/capture/bulk-capture";
import {
  captureAndSchedule,
  loadUserVaultSnapshot,
  logGrammarMistakeWithFsrs,
  searchStudyNotesForUser,
} from "@/lib/capture/capture-service";
import { mcpToolSchemas } from "@/lib/capture/schemas";
import { updateVocabForUser, VocabEditConflictError } from "@/lib/capture/update-vocab";
import { registerExamTools } from "@/lib/mcp/exam-tools";
import { registerShadowingTools } from "@/lib/mcp/shadowing-tools";
import { registerSpeakingTools } from "@/lib/mcp/speaking-tools";
import { registerTodayTool } from "@/lib/mcp/today-tool";
import { registerStudyTools } from "@/lib/mcp/study-tools";
import { requireMcpAuth } from "@better-auth/mcp";
import { authOrigin, getAuth } from "@/lib/auth/auth";
import { activeUser, DEMO_USER, extractApiKeyToken, verifyApiKeyHeader } from "@/lib/auth/session";
import { getDb, isDemoMode, schema } from "@/lib/db";
import { findStrugglingWords } from "@/lib/fsrs/struggling-words";
import { getWeaknessInsightsForUser } from "@/lib/ielts/store";

export const runtime = "nodejs";

/** The kind of logged mistake that belongs to each `get_weaknesses` category. */
const CATEGORY_ERROR_TYPES = {
  grammar: "grammar",
  vocab: "vocab",
  pronunciation: "pronunciation",
  fluency: "phrasing",
  ielts: undefined,
} as const;

function createFluencyMcpServer(userId: string): McpServer {
  const server = new McpServer(
    { name: "fluency-studio", version: "1.0.0" },
    {
      instructions:
        "Fluency Studio is the learner's English study app. When they ask what to study today, call get_today_plan and follow its next step. When they want to practice speaking, or ask what to talk about, call get_speaking_plan and hold the conversation yourself. When that conversation ends or they ask you to save it, call save_speaking_session once. When they want shadowing (you say a line, they repeat it), call get_shadowing_plan, and save it only with save_shadowing_practice. When they took an exam, save it with save_exam.",
    },
  );

  server.registerTool(
    "save_vocabulary_item",
    {
      title: "Save Vocabulary Item",
      description:
        "Save an English word, idiom, or phrasal verb with optional context sentence and Egyptian Arabic meaning into Fluency Studio's FSRS vault (automatically deduplicating and boosting struggle priority). To correct the text of a saved word, use update_vocabulary_item instead.",
      inputSchema: mcpToolSchemas.save_vocabulary_item,
    },
    async (args) => {
      const result = await captureAndSchedule({
        userId,
        text: args.term,
        url: args.sourceUrl,
        contextSentence: args.contextSentence,
        sourceType: args.sourceType ?? "mcp",
        tags: args.tags,
        known: { primaryMeaningAr: args.meaningAr },
      });

      const meaningAr = result.item.primaryMeaningAr
        ? `المعنى بالمصري: ${result.item.primaryMeaningAr}`
        : "الشرح لسه مش جاهز وهيتضاف لوحده أول ما الـ AI يرد.";
      const summaryAr =
        result.status === "deduplicated"
          ? `الكلمة "${result.item.term}" موجودة أصلاً في خزنتك (اتسجلت ${result.item.lookupStruggleCount} مرات)، فرفعنا أولوية مراجعتها في الـ FSRS. ${meaningAr}`
          : `تم حفظ "${result.item.term}" في خزنتك وجدولتها للمراجعة بالـ FSRS! ${meaningAr}`;

      return {
        content: [
          {
            type: "text",
            text: JSON.stringify(
              {
                status: result.status,
                summaryAr,
                toastMessage: result.toastMessage,
                item: {
                  id: result.item.id,
                  term: result.item.term,
                  ipa: result.item.ipa,
                  cefrLevel: result.item.cefrLevel,
                  primaryMeaningAr: result.item.primaryMeaningAr,
                  lookupStruggleCount: result.item.lookupStruggleCount,
                },
                nextReviewDue: result.card.due,
              },
              null,
              2,
            ),
          },
        ],
      };
    },
  );

  server.registerTool(
    "update_vocabulary_item",
    {
      title: "Correct Saved Vocabulary Item",
      description:
        "Correct the word type, Egyptian Arabic meaning, explanation, memory tip, example translations or meanings list of a word already saved in Fluency Studio. Use search_study_notes first to read the saved text. Fields you leave out stay as they are, and the review schedule does not change.",
      inputSchema: mcpToolSchemas.update_vocabulary_item,
      annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: true, openWorldHint: false },
    },
    async ({ term, type, meaningAr, explanationAr, memoryTipAr, examples, meanings }) => {
      const fail = (text: string) => ({ isError: true, content: [{ type: "text" as const, text }] });
      if ([type, meaningAr, explanationAr, memoryTipAr, examples, meanings].every((field) => field === undefined)) {
        return fail("Nothing to change. Send type, meaningAr, explanationAr, memoryTipAr, examples or meanings.");
      }

      let result;
      try {
        result = await updateVocabForUser(
          userId,
          { term },
          { type, primaryMeaningAr: meaningAr, nuanceAr: explanationAr, mnemonicAr: memoryTipAr, examples, meanings },
        );
      } catch (error) {
        if (!(error instanceof VocabEditConflictError)) throw error;
        return fail(`${error.message} Use search_study_notes to read the saved text.`);
      }
      if (!result) {
        return fail(`"${term}" is not saved in the vault. Use search_study_notes to find the saved term.`);
      }

      const { item, needsIndexing } = result;
      if (needsIndexing) {
        after(() => indexImportedItems(userId, { vocabIds: [item.id], grammarIds: [] }));
      }
      return {
        content: [
          {
            type: "text",
            text: JSON.stringify(
              {
                status: "updated",
                summaryAr: `تم تعديل "${item.term}" في خزنتك.`,
                item: {
                  id: item.id,
                  term: item.term,
                  type: item.type,
                  primaryMeaningAr: item.primaryMeaningAr,
                  nuanceAr: item.nuanceAr,
                  mnemonicAr: item.mnemonicAr,
                  examples: item.examples,
                  allMeanings: item.allMeanings,
                },
              },
              null,
              2,
            ),
          },
        ],
      };
    },
  );

  server.registerTool(
    "log_grammar_mistake",
    {
      title: "Log Grammar or Speaking Mistake",
      description:
        "Record a learner's English mistake alongside the natural corrected version and Egyptian Arabic explanation, creating an FSRS correction card. After a speaking practice, send its corrections with save_speaking_session instead.",
      inputSchema: mcpToolSchemas.log_grammar_mistake,
    },
    async (args) => {
      const result = await logGrammarMistakeWithFsrs({
        userId,
        userSentence: args.userSentence,
        correctedSentence: args.correctedSentence,
        explanationAr: args.explanationAr,
        errorType: args.errorType,
      });

      return {
        content: [
          {
            type: "text",
            text: JSON.stringify(
              {
                status: result.capture.status,
                correctionId: result.correctionId,
                userSentence: args.userSentence,
                correctedSentence: args.correctedSentence,
                explanationAr: result.capture.item.primaryMeaningAr,
                nextReviewDue: result.capture.card.due,
              },
              null,
              2,
            ),
          },
        ],
      };
    },
  );

  server.registerTool(
    "search_study_notes",
    {
      title: "Search Study Notes",
      description:
        "Search saved vocabulary items and grammar notes in Fluency Studio by keyword and optional CEFR level.",
      inputSchema: mcpToolSchemas.search_study_notes,
    },
    async (args) => {
      const { vocabMatches, grammarMatches } = await searchStudyNotesForUser({
        userId,
        query: args.query,
        limit: args.limit,
        cefrLevel: args.cefrLevel,
      });

      return {
        content: [
          {
            type: "text",
            text: JSON.stringify(
              {
                query: args.query,
                vocabCount: vocabMatches.length,
                grammarCount: grammarMatches.length,
                vocab: vocabMatches.map((item) => ({
                  id: item.id,
                  term: item.term,
                  type: item.type,
                  ipa: item.ipa,
                  cefrLevel: item.cefrLevel,
                  primaryMeaningAr: item.primaryMeaningAr,
                  nuanceAr: item.nuanceAr,
                  mnemonicAr: item.mnemonicAr,
                  examples: item.examples,
                  allMeanings: item.allMeanings,
                  lookupStruggleCount: item.lookupStruggleCount,
                })),
                grammar: grammarMatches.map((note) => ({
                  id: note.id,
                  title: note.title,
                  cefrLevel: note.cefrLevel,
                  explanationAr: note.explanationAr,
                  commonMistakesAr: note.commonMistakesAr,
                })),
              },
              null,
              2,
            ),
          },
        ],
      };
    },
  );

  server.registerTool(
    "get_weaknesses",
    {
      title: "Get Learner Weaknesses",
      description:
        "Retrieve the learner's highest-struggle FSRS vocabulary items, logged mistakes, pronunciation and IELTS weaknesses, and Egyptian Arabic coaching focus. Use category to get one kind only. Everything returned comes from the learner's own activity; an empty list means nothing is recorded yet.",
      inputSchema: mcpToolSchemas.get_weaknesses,
    },
    async (args) => {
      const limit = args.limit ?? 10;
      const snapshot = await loadUserVaultSnapshot(userId);
      const nowMs = Date.now();

      const cardByItemId = new Map(
        snapshot.cards
          .filter((card) => card.itemType === "vocab")
          .map((card) => [card.itemId, card]),
      );

      const { category } = args;
      const errorType = category && CATEGORY_ERROR_TYPES[category];
      const mistakes = snapshot.vocab
        .filter(
          (item) =>
            item.type === "correction" &&
            (!category || (errorType !== undefined && item.tags.includes(errorType))),
        )
        .map((item) => ({ ...item, lapses: cardByItemId.get(item.id)?.lapses ?? 0 }));
      const struggleVocab = [
        ...(!category || category === "vocab" ? findStrugglingWords(snapshot.vocab, snapshot.cards) : []),
        ...mistakes,
      ]
        .sort((a, b) => b.lookupStruggleCount + b.lapses - (a.lookupStruggleCount + a.lapses))
        .slice(0, limit)
        .map((item) => {
          const card = cardByItemId.get(item.id);
          return {
            id: item.id,
            term: item.term,
            type: item.type,
            cefrLevel: item.cefrLevel,
            primaryMeaningAr: item.primaryMeaningAr,
            lookupStruggleCount: item.lookupStruggleCount,
            lapses: item.lapses,
            due: card?.due ?? null,
            isDueNow: card ? new Date(card.due).getTime() <= nowMs : false,
          };
        });

      const db = getDb();
      const { pronunciationWeaknesses, speakingCorrections } = schema;
      const [{ personalInsights }, pronunciationRows, correctionRows] = await Promise.all([
        getWeaknessInsightsForUser(userId),
        category && category !== "pronunciation"
          ? []
          : db
              .select()
              .from(pronunciationWeaknesses)
              // Sounds without errors are starter drills, not weaknesses.
              .where(and(eq(pronunciationWeaknesses.userId, userId), gt(pronunciationWeaknesses.errorCount, 0)))
              .orderBy(desc(pronunciationWeaknesses.errorCount))
              .limit(limit),
        category && !errorType
          ? []
          : db
              .select()
              .from(speakingCorrections)
              .where(
                and(
                  eq(speakingCorrections.userId, userId),
                  errorType ? eq(speakingCorrections.errorType, errorType) : undefined,
                ),
              )
              .orderBy(desc(speakingCorrections.createdAt))
              .limit(limit),
      ]);

      return {
        content: [
          {
            type: "text",
            text: JSON.stringify(
              {
                category: category ?? "all",
                highestStruggleItems: struggleVocab,
                weaknessInsights: personalInsights
                  .filter((insight) => !category || insight.category === category)
                  .slice(0, limit)
                  .map((row) => ({
                    category: row.category,
                    title: row.title,
                    summaryAr: row.summaryAr,
                    priorityScore: row.priorityScore,
                  })),
                pronunciationWeaknesses: pronunciationRows.map((row) => ({
                  phonemeOrPattern: row.phonemeOrPattern,
                  exampleWord: row.exampleWord,
                  tipAr: row.tipAr,
                  errorCount: row.errorCount,
                })),
                recentCorrections: correctionRows.map((row) => ({
                  userSentence: row.userSentence,
                  correctedSentence: row.correctedSentence,
                  errorType: row.errorType,
                  explanationAr: row.explanationAr,
                })),
              },
              null,
              2,
            ),
          },
        ],
      };
    },
  );

  registerStudyTools(server, userId);
  registerTodayTool(server, userId);
  registerSpeakingTools(server, userId);
  registerShadowingTools(server, userId);
  registerExamTools(server, userId);
  return server;
}

async function handleMcpRequest(request: Request): Promise<Response> {
  const live = !isDemoMode();
  const origin = live ? authOrigin() : new URL(request.url).origin;
  const unauthorized = () => NextResponse.json({ error: "Unauthorized" }, {
    status: 401,
    headers: { "WWW-Authenticate": `Bearer resource_metadata="${origin}/.well-known/oauth-protected-resource"` },
  });
  const token = extractApiKeyToken(request);
  if (!live || request.headers.has("x-api-key") || (token && !token.includes("."))) {
    const key = await verifyApiKeyHeader(request);
    if (key.valid && key.userId) return serve(request, key.userId);
    if (!live && request.headers.get("x-demo-mcp")?.trim()) return serve(request, DEMO_USER.id);
    return unauthorized();
  }
  if (!token && !request.headers.has("authorization")) return unauthorized();

  return requireMcpAuth(getAuth(), async (req, { sub, azp, iat }) => {
    if (!sub || typeof azp !== "string" || typeof iat !== "number" || !await activeUser(sub)) {
      return unauthorized();
    }
    // Offline refresh can omit sid. Require a grant from no later than the JWT's
    // issuance second (accounting for sub-second truncation in integer `iat`),
    // so deleting consent also invalidates stateless tokens after restoration.
    const { oauthConsent } = schema;
    const [grant] = await getDb().select({ id: oauthConsent.id }).from(oauthConsent)
      .where(and(
        eq(oauthConsent.userId, sub),
        eq(oauthConsent.clientId, azp),
        arrayContains(oauthConsent.scopes, ["mcp:tools"]),
        lte(oauthConsent.createdAt, new Date(iat * 1000 + 999)),
      )).limit(1);
    return grant ? serve(req, sub) : unauthorized();
  }, { issuer: origin, resource: `${origin}/api/mcp`, requiredScopes: ["mcp:tools"] })(request);
}

function methodNotAllowed() {
  return NextResponse.json(
    {
      jsonrpc: "2.0",
      error: { code: -32000, message: "Method not allowed. Use POST for MCP requests." },
      id: null,
    },
    { status: 405, headers: { Allow: "POST, DELETE" } },
  );
}

async function serve(request: Request, userId: string) {
  if (request.method === "GET") return methodNotAllowed();
  const server = createFluencyMcpServer(userId);
  const transport = new WebStandardStreamableHTTPServerTransport({
    sessionIdGenerator: undefined,
    enableJsonResponse: true,
  });

  await server.connect(transport);
  return transport.handleRequest(request);
}

export async function POST(request: Request) {
  return handleMcpRequest(request);
}

/**
 * The server is stateless (no session ids), so it never pushes server-initiated messages.
 * GET still goes through auth so unauthenticated clients get the OAuth discovery 401,
 * but an authorized GET answers 405 instead of opening an SSE stream that would only
 * hold the function open until the platform timeout.
 */
export async function GET(request: Request) {
  return handleMcpRequest(request);
}

export async function DELETE(request: Request) {
  return handleMcpRequest(request);
}
