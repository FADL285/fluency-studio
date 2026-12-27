import type { AccentPreference } from "@/lib/types/domain";

/**
 * Reads English text aloud with the voices built into the learner's browser or phone.
 * Free, works on every supported device, and starts without a server round trip.
 */

/** ended: read to the end. stopped: cancelled or replaced by other audio. failed: could not play. */
export type SpeechOutcome = "ended" | "stopped" | "failed";

export interface SpeakOptions {
  accent: AccentPreference;
  rate?: number;
  /** Runs once the voice is really heard: a browser can accept speech and never start it. */
  onStart?: () => void;
  onDone?: (outcome: SpeechOutcome) => void;
}

/** Some browsers accept speak() and then never start or report an error. */
const START_TIMEOUT_MS = 8000;

let current: { utterance: SpeechSynthesisUtterance; finish: (outcome: SpeechOutcome) => void } | null =
  null;

function getSynth(): SpeechSynthesis | null {
  return typeof window !== "undefined" && "speechSynthesis" in window
    ? window.speechSynthesis
    : null;
}

/** Android reports "en_US" where other platforms report "en-US". */
function languageOf(voice: SpeechSynthesisVoice): string {
  return voice.lang.replace("_", "-").toLowerCase();
}

function qualityOf(voice: SpeechSynthesisVoice): number {
  if (/natural|premium|enhanced|neural/i.test(voice.name)) return 2;
  if (/google/i.test(voice.name)) return 1;
  return 0;
}

/** Best-sounding voice in the learner's accent, or in any English accent if there is none. */
export function pickVoice(
  voices: SpeechSynthesisVoice[],
  accent: AccentPreference,
  online = true,
): SpeechSynthesisVoice | null {
  const usable = voices.filter((voice) => online || voice.localService);
  const wanted = accent === "UK" ? "en-gb" : "en-us";
  const sameAccent = usable.filter((voice) => languageOf(voice).startsWith(wanted));
  const candidates = sameAccent.length
    ? sameAccent
    : usable.filter((voice) => languageOf(voice).startsWith("en"));
  return candidates.reduce<SpeechSynthesisVoice | null>(
    (best, voice) => (best && qualityOf(best) >= qualityOf(voice) ? best : voice),
    null,
  );
}

// Chrome loads its voice list on the first request, so ask before the first tap.
getSynth()?.getVoices();

/** Stops whatever this module is reading. */
export function stopSpeaking(): void {
  current?.finish("stopped");
  getSynth()?.cancel();
}

/**
 * Starts reading `text`, replacing anything already playing. Call it directly from a tap:
 * iOS blocks speech that starts later. Returns false when the browser has no speech support;
 * `onDone` is then never called. Otherwise `onDone` runs exactly once.
 */
export function speak(text: string, { accent, rate = 1, onStart, onDone }: SpeakOptions): boolean {
  const synth = getSynth();
  if (!synth) return false;
  stopSpeaking();

  const utterance = new SpeechSynthesisUtterance(text);
  utterance.lang = accent === "UK" ? "en-GB" : "en-US";
  utterance.rate = rate;
  const voice = pickVoice(synth.getVoices(), accent, navigator.onLine);
  if (voice) utterance.voice = voice;

  const finish = (outcome: SpeechOutcome) => {
    if (current?.utterance !== utterance) return;
    clearTimeout(startTimer);
    current = null;
    onDone?.(outcome);
  };
  const startTimer = setTimeout(() => {
    finish("failed");
    synth.cancel();
  }, START_TIMEOUT_MS);

  utterance.onstart = () => {
    clearTimeout(startTimer);
    if (current?.utterance === utterance) onStart?.();
  };
  utterance.onend = () => finish("ended");
  utterance.onerror = () => finish("failed");

  // Holding the utterance also keeps Chrome from collecting it before `onend` fires.
  current = { utterance, finish };
  synth.speak(utterance);
  return true;
}
