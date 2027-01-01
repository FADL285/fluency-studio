import type { TutorEvent, TutorMessage } from "@/lib/assistant/types";

/** The server hands a silent model over after 20 seconds, so a longer silence is the connection. */
const SILENCE_MS = 45_000;

/** Why a question has no reply, in words for the learner. */
class TutorFailure extends Error {}

const offline = () => typeof navigator !== "undefined" && navigator.onLine === false;

async function refusalMessage(response: Response): Promise<string> {
  if (response.status === 401) return "You are signed out. Sign in again, then ask again.";
  const body = (await response.json().catch(() => null)) as { error?: unknown } | null;
  return typeof body?.error === "string"
    ? body.error
    : "The app's server had a problem. Try again in a moment.";
}

/**
 * Sends one question and passes on each step of the answer. Resolves with the reply; otherwise
 * throws an Error whose message says what went wrong.
 */
export async function askTutor(
  question: { message: string; messageId: string; chatId: string },
  onEvent: (event: TutorEvent) => void,
): Promise<TutorMessage> {
  const silence = new AbortController();
  let timer = setTimeout(() => silence.abort(), SILENCE_MS);
  let saved = false;
  try {
    const response = await fetch("/api/assistant", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(question),
      signal: silence.signal,
    });
    if (!response.ok || !response.body) throw new TutorFailure(await refusalMessage(response));

    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let buffer = "";
    for (;;) {
      const { done, value } = await reader.read();
      clearTimeout(timer);
      timer = setTimeout(() => silence.abort(), SILENCE_MS);
      buffer += decoder.decode(value, { stream: !done });
      const lines = buffer.split("\n");
      buffer = lines.pop() ?? "";
      for (const line of lines) {
        if (!line.trim()) continue;
        const event = JSON.parse(line) as TutorEvent;
        if (event.type === "done") return event.reply;
        if (event.type === "error") throw new TutorFailure(event.message);
        if (event.type === "saved") saved = true;
        onEvent(event);
      }
      if (done) throw new Error("The stream ended early.");
    }
  } catch (error) {
    if (error instanceof TutorFailure) throw error;
    if (silence.signal.aborted) throw new TutorFailure("No answer for 45 seconds. Try again.");
    if (offline()) throw new TutorFailure("You are offline. Try again when the internet is back.");
    throw new TutorFailure(
      saved
        ? "The connection dropped while the tutor was answering. Try again to get the reply."
        : "The connection dropped before the server confirmed your question. Check your internet and try again.",
    );
  } finally {
    clearTimeout(timer);
  }
}
