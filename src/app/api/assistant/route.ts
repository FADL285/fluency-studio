import { after, NextResponse } from "next/server";
import { z } from "zod";
import { getTutorChats } from "@/lib/assistant/chats";
import { answerQuestion } from "@/lib/assistant/reply";
import type { TutorEvent } from "@/lib/assistant/types";
import { resolveRequestUser } from "@/lib/auth/session";

export const runtime = "nodejs";
export const maxDuration = 120;

const questionSchema = z.object({
  message: z.string().trim().min(1).max(3000),
  /** Made by the client, so asking again after a failure is the same question. */
  messageId: z.uuid(),
  /** Also made by the client: the first question with a new id starts that chat. */
  chatId: z.string().trim().min(1).max(100),
});

/** The learner's chats, and the newest one with its messages. */
export async function GET(request: Request) {
  const user = await resolveRequestUser(request);
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  return NextResponse.json(await getTutorChats(user.id));
}

/** Answers a question as a stream of `TutorEvent` lines (NDJSON). */
export async function POST(request: Request) {
  const user = await resolveRequestUser(request);
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const parsed = questionSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json(
      { error: "This question can't be sent. Keep it under 3,000 characters, or reload the page." },
      { status: 400 },
    );
  }

  const encoder = new TextEncoder();
  let connected = true;
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      const send = (event: TutorEvent) => {
        if (connected) controller.enqueue(encoder.encode(`${JSON.stringify(event)}\n`));
      };
      const answered = answerQuestion({ userId: user.id, ...parsed.data }, send).finally(() => {
        if (connected) controller.close();
      });
      // A phone that loses its connection must not stop the reply from being saved.
      after(() => answered);
    },
    cancel() {
      connected = false;
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "application/x-ndjson; charset=utf-8",
      "Cache-Control": "no-store, no-transform",
      "X-Accel-Buffering": "no",
    },
  });
}
