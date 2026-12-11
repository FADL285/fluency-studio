import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import { desc, eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import {
  captureAndSchedule,
  loadUserVaultSnapshot,
  logGrammarMistakeWithFsrs,
  searchStudyNotesForUser,
} from "@/features/capture/capture-service";
import { mcpToolSchemas } from "@/features/capture/schemas";
import { DEMO_USER, verifyApiKeyHeader } from "@/lib/auth/session";
import { getDb, isDatabaseConfigured, schema } from "@/lib/db";
import { getDemoStore } from "@/lib/demo/store";

export const runtime = "nodejs";

async function authenticateMcpRequest(
  request: Request,
): Promise<{ userId: string } | null> {
  const apiKeyResult = await verifyApiKeyHeader(request);
  if (apiKeyResult.valid && apiKeyResult.userId) {
    return { userId: apiKeyResult.userId };
  }

  if (!isDatabaseConfigured()) {
    const hasDemoHeader = Boolean(request.headers.get("x-demo-mcp")?.trim());
    if (hasDemoHeader) {
      return { userId: DEMO_USER.id };
    }
  }

  return null;
}

function createFluencyMcpServer(userId: string): McpServer {
  const server = new McpServer({
    name: "fluency-studio",
    version: "1.0.0",
  });

  server.registerTool(
    "save_vocabulary_item",
    {
      title: "Save Vocabulary Item",
      description:
        "Save an English word, idiom, or phrasal verb with optional context sentence and Egyptian Arabic meaning into Fluency Studio's FSRS vault (automatically deduplicating and boosting struggle priority).",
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
        meaningArOverride: args.meaningAr,
      });

      const summaryAr =
        result.status === "deduplicated"
          ? `الكلمة "${result.item.term}" موجودة أصلاً في خزنتك (اتسجلت ${result.item.lookupStruggleCount} مرات)، فرفعنا أولوية مراجعتها في الـ FSRS. المعنى بالمصري: ${result.item.primaryMeaningAr}`
          : `تم حفظ "${result.item.term}" في خزنتك وجدولتها للمراجعة بالـ FSRS! المعنى بالمصري: ${result.item.primaryMeaningAr}`;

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
    "log_grammar_mistake",
    {
      title: "Log Grammar or Speaking Mistake",
      description:
        "Record a learner's English mistake alongside the natural corrected version and Egyptian Arabic explanation, creating an FSRS correction card.",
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
                  ipa: item.ipa,
                  cefrLevel: item.cefrLevel,
                  primaryMeaningAr: item.primaryMeaningAr,
                  nuanceAr: item.nuanceAr,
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
        "Retrieve the learner's highest-struggle FSRS vocabulary items, recent grammar/pronunciation weaknesses, and Egyptian Arabic coaching focus.",
      inputSchema: mcpToolSchemas.get_weaknesses,
    },
    async (args) => {
      const limit = args.limit ?? 10;
      const snapshot = await loadUserVaultSnapshot(userId);
      const nowMs = Date.now();

      const cardByItemId = new Map(
        snapshot.cards.map((card) => [card.itemId, card]),
      );

      const struggleVocab = snapshot.vocab
        .filter((item) => {
          if (args.category === "grammar" && item.type !== "correction") {
            return false;
          }
          return item.lookupStruggleCount > 0 || item.type === "correction";
        })
        .sort((a, b) => b.lookupStruggleCount - a.lookupStruggleCount)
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
            lapses: card?.lapses ?? 0,
            due: card?.due ?? null,
            isDueNow: card ? new Date(card.due).getTime() <= nowMs : false,
          };
        });

      if (!isDatabaseConfigured()) {
        const store = getDemoStore();
        return {
          content: [
            {
              type: "text",
              text: JSON.stringify(
                {
                  weaknessFocusAr: store.stats.weaknessFocusAr,
                  highestStruggleItems: struggleVocab,
                  pronunciationWeaknesses: [
                    {
                      phonemeOrPattern: "/p/ vs /b/ aspiration",
                      exampleWord: "deploy / pipeline",
                      tipAr:
                        "طلّع هواء خفيف مع حرف P عشان ما يتنطقش زي B، خصوصاً في كلمات الشغل زي deploy.",
                    },
                    {
                      phonemeOrPattern: "/θ/ and /ð/ (th)",
                      exampleWord: "Thursday / though",
                      tipAr:
                        "طرف لسانك يلمس سنّانك الفوقانية بالراحة بدل ما تقلبها S أو Z.",
                    },
                  ],
                },
                null,
                2,
              ),
            },
          ],
        };
      }

      const db = getDb();
      const [insights, pronunciationRows, correctionRows] = await Promise.all([
        db
          .select()
          .from(schema.weaknessInsights)
          .where(eq(schema.weaknessInsights.userId, userId))
          .orderBy(desc(schema.weaknessInsights.priorityScore))
          .limit(limit),
        db
          .select()
          .from(schema.pronunciationWeaknesses)
          .where(eq(schema.pronunciationWeaknesses.userId, userId))
          .orderBy(desc(schema.pronunciationWeaknesses.errorCount))
          .limit(limit),
        db
          .select()
          .from(schema.speakingCorrections)
          .where(eq(schema.speakingCorrections.userId, userId))
          .orderBy(desc(schema.speakingCorrections.createdAt))
          .limit(limit),
      ]);

      return {
        content: [
          {
            type: "text",
            text: JSON.stringify(
              {
                category: args.category ?? "all",
                highestStruggleItems: struggleVocab,
                weaknessInsights: insights
                  .filter(
                    (row) => !args.category || row.category === args.category,
                  )
                  .map((row) => ({
                    category: row.category,
                    title: row.title,
                    summaryAr: row.summaryAr,
                    frequencyCount: row.frequencyCount,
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

  return server;
}

async function handleMcpRequest(request: Request): Promise<Response> {
  const auth = await authenticateMcpRequest(request);
  if (!auth) {
    return NextResponse.json(
      {
        error:
          "Unauthorized. Supply Authorization: Bearer <API_KEY> or x-api-key.",
      },
      { status: 401 },
    );
  }

  const server = createFluencyMcpServer(auth.userId);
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

export async function GET(request: Request) {
  return handleMcpRequest(request);
}

export async function DELETE(request: Request) {
  return handleMcpRequest(request);
}
