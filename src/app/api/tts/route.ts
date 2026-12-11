import { NextResponse } from "next/server";
import { resolveRequestUser } from "@/lib/auth/session";
import { synthesizeSpeechBuffer } from "@/lib/tts/edge-tts";
import type { AccentPreference } from "@/lib/types/domain";

export const runtime = "nodejs";

const MAX_TTS_TEXT_LENGTH = 1000;
const RATE_PATTERN = /^[+-]?\d{1,2}%$/;

/**
 * GET /api/tts?text=...&accent=US|UK&rate=+0%
 * Streams MP3 audio from Edge TTS for authenticated users, or returns HTTP 503 with `{ fallback: 'web_speech' }`.
 */
export async function GET(request: Request) {
  const user = await resolveRequestUser(request);
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { searchParams } = new URL(request.url);
  const text = searchParams.get("text")?.trim() ?? "";
  const rawAccent = searchParams.get("accent")?.toUpperCase();
  const accent: AccentPreference = rawAccent === "UK" ? "UK" : "US";
  const rawRate = searchParams.get("rate")?.trim() || "+0%";
  const rate = RATE_PATTERN.test(rawRate) ? rawRate : "+0%";

  if (!text) {
    return NextResponse.json(
      { error: "Missing required 'text' query parameter." },
      { status: 400 },
    );
  }

  if (text.length > MAX_TTS_TEXT_LENGTH) {
    return NextResponse.json(
      { error: `Text exceeds maximum length of ${MAX_TTS_TEXT_LENGTH} characters.` },
      { status: 400 },
    );
  }

  try {
    const audioBuffer = await synthesizeSpeechBuffer({ text, accent, rate });
    return new NextResponse(new Uint8Array(audioBuffer), {
      status: 200,
      headers: {
        "Content-Type": "audio/mpeg",
        "Content-Length": String(audioBuffer.byteLength),
        "Cache-Control": "private, max-age=3600",
      },
    });
  } catch {
    return NextResponse.json(
      {
        fallback: "web_speech",
        error: "Edge TTS is temporarily unavailable.",
      },
      { status: 503 },
    );
  }
}
