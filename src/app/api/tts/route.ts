import { NextResponse } from "next/server";
import { synthesizeSpeechBuffer } from "@/lib/tts/edge-tts";
import type { AccentPreference } from "@/lib/types/domain";

export const runtime = "nodejs";

/**
 * GET /api/tts?text=...&accent=US|UK&rate=+0%
 * Streams MP3 audio from Edge TTS, or returns HTTP 503 with `{ fallback: 'web_speech' }` if unavailable.
 */
export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const text = searchParams.get("text")?.trim() ?? "";
  const rawAccent = searchParams.get("accent")?.toUpperCase();
  const accent: AccentPreference = rawAccent === "UK" ? "UK" : "US";
  const rate = searchParams.get("rate")?.trim() || "+0%";

  if (!text) {
    return NextResponse.json(
      { error: "Missing required 'text' query parameter." },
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
        "Cache-Control": "public, max-age=3600",
      },
    });
  } catch (error) {
    return NextResponse.json(
      {
        fallback: "web_speech",
        error:
          error instanceof Error
            ? error.message
            : "Edge TTS is temporarily unavailable.",
      },
      { status: 503 },
    );
  }
}
