import "server-only";
import { Communicate } from "@travisvn/edge-tts";
import type { AccentPreference } from "@/lib/types/domain";

const EDGE_TTS_VOICES: Record<AccentPreference, string> = {
  US: "en-US-AriaNeural",
  UK: "en-GB-SoniaNeural",
};

export interface SynthesizeSpeechOptions {
  text: string;
  accent?: AccentPreference;
  rate?: string;
  timeoutMs?: number;
}

/**
 * Synthesizes natural English speech into an MP3 Buffer using Microsoft Edge neural voices.
 */
export async function synthesizeSpeechBuffer({
  text,
  accent = "US",
  rate = "+0%",
  timeoutMs = 5000,
}: SynthesizeSpeechOptions): Promise<Buffer> {
  const cleanedText = text.trim().slice(0, 1200);
  if (!cleanedText) {
    throw new Error("Cannot synthesize empty text.");
  }

  const voice = EDGE_TTS_VOICES[accent] ?? EDGE_TTS_VOICES.US;
  const communicate = new Communicate(cleanedText, {
    voice,
    rate,
    connectionTimeout: timeoutMs,
  });

  const chunks: Buffer[] = [];

  const synthesizePromise = (async () => {
    for await (const chunk of communicate.stream()) {
      if (chunk.type === "audio" && chunk.data) {
        chunks.push(chunk.data);
      }
    }
    if (chunks.length === 0) {
      throw new Error("Edge TTS returned no audio chunks.");
    }
    return Buffer.concat(chunks);
  })();

  const timeoutPromise = new Promise<never>((_, reject) => {
    setTimeout(() => {
      reject(new Error(`Edge TTS timed out after ${timeoutMs}ms`));
    }, timeoutMs);
  });

  return Promise.race([synthesizePromise, timeoutPromise]);
}
