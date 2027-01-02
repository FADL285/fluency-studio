import "server-only";
import { and, asc, desc, eq, exists, ne, notLike, sql } from "drizzle-orm";
import { getDb, schema } from "@/lib/db";
import type {
  TutorChat,
  TutorChatsResponse,
  TutorChatSummary,
  TutorMessage,
} from "@/lib/assistant/types";

const { assistantThreads: chats, assistantMessages: messages } = schema;

/** Not "rag_coach", which older versions used: the database allows one of those per learner. */
const CONTEXT_TYPE = "chat";
const TITLE_LENGTH = 80;
/** How many earlier messages the tutor reads with a question. */
const HISTORY_LENGTH = 6;

/** Older versions saved a made-up greeting as the first message of a chat. */
const notAGreeting = notLike(messages.id, "welcome-%");

/** One reply per question, so a retry can never add a second one. */
const replyIdFor = (questionId: string) => `reply-${questionId}`;

type MessageRow = typeof messages.$inferSelect;

function toMessage(row: MessageRow): TutorMessage {
  const meta = (row.metadata ?? {}) as Pick<TutorMessage, "suggestedVocab" | "citations">;
  return {
    id: row.id,
    role: row.role === "user" ? "user" : "assistant",
    content: row.content,
    suggestedVocab: meta.suggestedVocab,
    citations: meta.citations,
    createdAt: row.createdAt.toISOString(),
  };
}

/**
 * Puts each reply right after its question. By time alone, a reply that was finished after the
 * learner lost the connection and asked something else would follow the wrong question.
 */
function pairReplies(list: TutorMessage[]): TutorMessage[] {
  const replies = new Map(list.map((message) => [message.id, message]));
  const paired = new Set(list.map((message) => replyIdFor(message.id)));
  return list
    .filter((message) => !paired.has(message.id))
    .flatMap((message) => {
      const reply = replies.get(replyIdFor(message.id));
      return reply ? [message, reply] : [message];
    });
}

/** For a query on chats: the questions in each, as titles. */
const questionsInChat = () =>
  getDb()
    .select({ title: sql<string>`left(${messages.content}, ${TITLE_LENGTH})`.as("title") })
    .from(messages)
    .where(and(eq(messages.threadId, chats.id), eq(messages.role, "user")));

const firstQuestion = () => sql<string>`(${questionsInChat().orderBy(asc(messages.createdAt)).limit(1)})`;

/** The learner's chats that have a question in them, newest first. */
async function listChats(userId: string): Promise<TutorChatSummary[]> {
  const rows = await getDb()
    .select({
      id: chats.id,
      // Chats of older versions all have the same saved title, so their first question names them.
      title: sql<string>`case when ${chats.contextType} = ${CONTEXT_TYPE} then ${chats.title}
        else ${firstQuestion()} end`,
      updatedAt: chats.updatedAt,
    })
    .from(chats)
    .where(and(eq(chats.userId, userId), exists(questionsInChat())))
    .orderBy(desc(chats.updatedAt));
  return rows.map((row) => ({ ...row, updatedAt: row.updatedAt.toISOString() }));
}

/** One of the learner's chats, or null when they have no chat with this id. */
export async function getTutorChat(userId: string, chatId: string): Promise<TutorChat | null> {
  const db = getDb();
  const [owned, rows] = await Promise.all([
    db
      .select({ id: chats.id })
      .from(chats)
      .where(and(eq(chats.id, chatId), eq(chats.userId, userId)))
      .limit(1),
    db
      .select()
      .from(messages)
      .where(and(eq(messages.threadId, chatId), notAGreeting))
      .orderBy(asc(messages.createdAt)),
  ]);
  return owned.length > 0 ? { id: chatId, messages: pairReplies(rows.map(toMessage)) } : null;
}

export async function getTutorChats(userId: string): Promise<TutorChatsResponse> {
  const list = await listChats(userId);
  return { chats: list, latest: list[0] ? await getTutorChat(userId, list[0].id) : null };
}

/** Deletes a chat with its messages. False when the learner has no chat with this id. */
export async function deleteTutorChat(userId: string, chatId: string): Promise<boolean> {
  const deleted = await getDb()
    .delete(chats)
    .where(and(eq(chats.id, chatId), eq(chats.userId, userId)))
    .returning({ id: chats.id });
  return deleted.length > 0;
}

export interface SavedQuestion {
  chatId: string;
  /** The messages before the question, oldest first. */
  history: TutorMessage[];
  /** Set when this question was answered before: the learner lost the connection, not the reply. */
  reply: TutorMessage | null;
}

/**
 * Saves a question before anyone tries to answer it, so a failure never loses it. Asking again
 * with the same `id` finds the saved question. Null when the chat or message is not the learner's.
 */
export async function saveQuestion(params: {
  userId: string;
  /** Made by the browser. The first question with a new id starts that chat. */
  chatId: string;
  id: string;
  content: string;
}): Promise<SavedQuestion | null> {
  const { userId, id, content } = params;
  const db = getDb();
  const now = new Date();

  const [asked] = await db
    .select({ chatId: chats.id, userId: chats.userId, role: messages.role })
    .from(messages)
    .innerJoin(chats, eq(chats.id, messages.threadId))
    .where(eq(messages.id, id))
    .limit(1);

  let chatId: string;
  if (asked) {
    if (asked.userId !== userId || asked.role !== "user") return null;
    chatId = asked.chatId;
    const [answered] = await db.select().from(messages).where(eq(messages.id, replyIdFor(id))).limit(1);
    if (answered) return { chatId, history: [], reply: toMessage(answered) };
    // A chat of an older version is named by its first question: save that name before this one moves.
    await db
      .update(chats)
      .set({ title: firstQuestion(), contextType: CONTEXT_TYPE })
      .where(and(eq(chats.id, chatId), ne(chats.contextType, CONTEXT_TYPE)));
    // Asked again: it belongs after everything said since, next to the reply it gets now.
    await db.update(messages).set({ createdAt: now }).where(eq(messages.id, id));
  } else {
    chatId = params.chatId;
    await db
      .insert(chats)
      .values({
        id: chatId,
        userId,
        title: content.slice(0, TITLE_LENGTH),
        contextType: CONTEXT_TYPE,
        createdAt: now,
        updatedAt: now,
      })
      .onConflictDoNothing();
    const [owned] = await db
      .select({ id: chats.id })
      .from(chats)
      .where(and(eq(chats.id, chatId), eq(chats.userId, userId)))
      .limit(1);
    if (!owned) return null;
    await db.insert(messages).values({ id, threadId: chatId, role: "user", content, createdAt: now });
  }

  const [recent] = await Promise.all([
    db
      .select()
      .from(messages)
      .where(and(eq(messages.threadId, chatId), notAGreeting))
      .orderBy(desc(messages.createdAt))
      .limit(HISTORY_LENGTH + 1),
    db.update(chats).set({ updatedAt: now }).where(eq(chats.id, chatId)),
  ]);
  const history = pairReplies(
    recent
      .filter((row) => row.id !== id)
      .slice(0, HISTORY_LENGTH)
      .reverse()
      .map(toMessage),
  );
  return { chatId, history, reply: null };
}

/** Saves the reply to a question. When two retries raced, both get the reply that was saved first. */
export async function saveReply(
  chatId: string,
  questionId: string,
  reply: Pick<TutorMessage, "content" | "citations" | "suggestedVocab">,
): Promise<TutorMessage> {
  const db = getDb();
  const id = replyIdFor(questionId);
  const [created] = await db
    .insert(messages)
    .values({
      id,
      threadId: chatId,
      role: "assistant",
      content: reply.content,
      metadata: { citations: reply.citations ?? [], suggestedVocab: reply.suggestedVocab ?? [] },
      createdAt: new Date(),
    })
    .onConflictDoNothing()
    .returning();
  if (created) return toMessage(created);
  const [first] = await db.select().from(messages).where(eq(messages.id, id)).limit(1);
  if (!first) throw new Error("The reply could not be saved.");
  return toMessage(first);
}
