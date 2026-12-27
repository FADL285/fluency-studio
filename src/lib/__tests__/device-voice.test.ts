import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { pickVoice, speak, stopSpeaking, type SpeechOutcome } from "@/lib/speech/device-voice";

function voice(name: string, lang: string, localService = true): SpeechSynthesisVoice {
  return { name, lang, localService, default: false, voiceURI: name };
}

describe("pickVoice", () => {
  const david = voice("Microsoft David", "en-US");
  const google = voice("Google US English", "en-US", false);
  const natural = voice("Microsoft Aria Online (Natural)", "en-US", false);
  const android = voice("English United Kingdom", "en_GB");
  const arabic = voice("Laila", "ar-EG");

  it("prefers natural voices, then Google's, over basic ones", () => {
    expect(pickVoice([david, google, natural], "US")).toBe(natural);
    expect(pickVoice([david, google], "US")).toBe(google);
  });

  it("matches Android's underscore language codes", () => {
    expect(pickVoice([david, android], "UK")).toBe(android);
  });

  it("uses only on-device voices when offline", () => {
    expect(pickVoice([natural, david], "US", false)).toBe(david);
  });

  it("falls back to another English accent, never another language", () => {
    expect(pickVoice([arabic, david], "UK")).toBe(david);
    expect(pickVoice([arabic], "US")).toBeNull();
  });
});

describe("speak", () => {
  class FakeUtterance {
    lang = "";
    rate = 1;
    voice: SpeechSynthesisVoice | null = null;
    onstart: (() => void) | null = null;
    onend: (() => void) | null = null;
    onerror: (() => void) | null = null;
    constructor(readonly text: string) {}
  }
  let spoken: FakeUtterance[];
  const cancel = vi.fn();

  beforeEach(() => {
    vi.useFakeTimers();
    spoken = [];
    cancel.mockClear();
    vi.stubGlobal("window", {
      speechSynthesis: {
        getVoices: () => [],
        speak: (utterance: FakeUtterance) => spoken.push(utterance),
        cancel,
      },
    });
    vi.stubGlobal("navigator", { onLine: true });
    vi.stubGlobal("SpeechSynthesisUtterance", FakeUtterance);
  });

  afterEach(() => {
    stopSpeaking();
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  it("reports the start only when the voice is really heard", () => {
    const onStart = vi.fn();
    speak("First line", { accent: "US", onStart });
    expect(onStart).not.toHaveBeenCalled();
    spoken[0].onstart?.();
    expect(onStart).toHaveBeenCalledTimes(1);

    // Accepted, then given up on after eight silent seconds.
    const never = vi.fn();
    speak("Second line", { accent: "US", onStart: never });
    vi.advanceTimersByTime(8_000);
    spoken[1].onstart?.();
    expect(never).not.toHaveBeenCalled();
  });

  it("starts at once in the learner's accent and reports the end once", () => {
    const outcomes: SpeechOutcome[] = [];
    expect(speak("hello", { accent: "UK", rate: 0.75, onDone: (o) => outcomes.push(o) })).toBe(true);
    expect(spoken[0]).toMatchObject({ text: "hello", lang: "en-GB", rate: 0.75 });
    spoken[0]?.onend?.();
    spoken[0]?.onerror?.();
    expect(outcomes).toEqual(["ended"]);
  });

  it("tells the first caller it was stopped, and ignores its late error event", () => {
    const first: SpeechOutcome[] = [];
    const second: SpeechOutcome[] = [];
    speak("one", { accent: "US", onDone: (o) => first.push(o) });
    speak("two", { accent: "US", onDone: (o) => second.push(o) });
    spoken[0]?.onerror?.();
    expect(first).toEqual(["stopped"]);
    expect(second).toEqual([]);
  });

  it("fails when the browser never starts, but not once it has started", () => {
    const silent: SpeechOutcome[] = [];
    speak("one", { accent: "US", onDone: (o) => silent.push(o) });
    vi.advanceTimersByTime(8000);
    expect(silent).toEqual(["failed"]);

    const long: SpeechOutcome[] = [];
    speak("two", { accent: "US", onDone: (o) => long.push(o) });
    spoken[1]?.onstart?.();
    vi.advanceTimersByTime(60_000);
    expect(long).toEqual([]);
  });

  it("returns false where speech is not supported", () => {
    vi.stubGlobal("window", {});
    expect(speak("hello", { accent: "US" })).toBe(false);
  });
});
