import { NextResponse } from "next/server";
import { z } from "zod";
import { askAi, refusalFor, type AiAnswer } from "@/lib/ai/ask";
import { readBase64Upload, type AiAttachment } from "@/lib/ai/attachment";
import { resolveRequestUser } from "@/lib/auth/session";
import { isDemoMode } from "@/lib/db";
import { journalSubmitSchema } from "@/lib/speaking/analysis";
import {
  createJournalEntryForUser,
  getJournalEntriesForUser,
} from "@/lib/speaking/store";

export const runtime = "nodejs";

const journalRequestEnvelopeSchema = z.object({
  entryText: z.string().optional(),
  promptEn: z.string().trim().max(500).optional(),
  mood: z.string().trim().max(80).optional(),
  audioBase64: z.string().max(15_000_000).optional(),
  mimeType: z.string().trim().max(120).optional(),
});

/** What the demo journal "hears", because Demo Mode never calls the AI. */
function demoTranscript(promptEn?: string): string {
  if (promptEn?.toLowerCase().includes("challenge")) {
    return "Today I worked on fixing a slow API endpoint and I am agree with my teammate that caching helped us save a lot of time.";
  }
  return "Today I practiced thinking directly in English for one minute and tried to explain my daily routine without translating in my head.";
}

function transcribeVoiceNote(
  userId: string,
  attachment: AiAttachment,
): Promise<AiAnswer<{ transcript: string }>> {
  return askAi({
    task: "journal_transcribe",
    userId,
    prompt: [
      "Transcribe this English speaking voice journal accurately word-for-word.",
      "Preserve natural phrasing and grammatical mistakes without polishing them yet.",
      'Return ONLY valid JSON: { "transcript": "..." }',
    ].join("\n"),
    attachment,
    shape: z.object({ transcript: z.string().trim() }),
    temperature: 0.1,
  });
}

/**
 * GET /api/journal
 * Lists previous 1-minute daily journal entries for the resolved user.
 */
export async function GET(request: Request) {
  const user = await resolveRequestUser(request);
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const entries = await getJournalEntriesForUser(user.id);
  return NextResponse.json({ entries }, { status: 200 });
}

/**
 * POST /api/journal
 * Validates a 1-minute daily journal submission (text or voice note audio),
 * generates a native rewrite + Egyptian Arabic coaching feedback, and returns HTTP 201.
 */
export async function POST(request: Request) {
  const user = await resolveRequestUser(request);
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload." }, { status: 400 });
  }

  const envelope = journalRequestEnvelopeSchema.safeParse(body);
  if (!envelope.success) {
    return NextResponse.json(
      {
        error: "Invalid journal request payload.",
        issues: envelope.error.issues,
      },
      { status: 400 },
    );
  }

  let resolvedEntryText = envelope.data.entryText?.trim() ?? "";

  if (resolvedEntryText.length < 5 && envelope.data.audioBase64) {
    const audio = readBase64Upload(envelope.data.audioBase64, envelope.data.mimeType, "audio/webm");
    if (audio) {
      const answer = await transcribeVoiceNote(user.id, audio);
      if (answer.ok) {
        resolvedEntryText = answer.data.transcript;
      } else if (answer.reason === "off" && isDemoMode()) {
        resolvedEntryText = demoTranscript(envelope.data.promptEn);
      } else {
        // The browser keeps the recording when the request fails, so it can be sent again.
        const { status, error } = refusalFor(answer);
        return NextResponse.json({ error }, { status });
      }
    }
  }

  const parsed = journalSubmitSchema.safeParse({
    entryText: resolvedEntryText,
    ...(envelope.data.promptEn ? { promptEn: envelope.data.promptEn } : {}),
    ...(envelope.data.mood ? { mood: envelope.data.mood } : {}),
  });

  if (!parsed.success) {
    return NextResponse.json(
      {
        error:
          "Please write or record at least 5 characters for your daily journal entry.",
        issues: parsed.error.issues,
      },
      { status: 400 },
    );
  }

  const entry = await createJournalEntryForUser(user.id, parsed.data);
  return NextResponse.json({ entry }, { status: 201 });
}
