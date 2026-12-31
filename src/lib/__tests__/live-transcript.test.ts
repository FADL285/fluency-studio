import { describe, expect, it } from "vitest";
import { hearLearner, LiveTranscript } from "@/lib/speaking/live-transcript";

describe("LiveTranscript", () => {
  it("joins finished pieces as they come, also in the middle of a word", () => {
    const transcript = new LiveTranscript();
    for (const piece of ["Yesterday I", " went to the off", "ice.", "It was", " busy."]) transcript.addFinished(piece);
    expect(transcript.text).toBe("Yesterday I went to the office. It was busy.");
  });

  it("never counts a guess as said twice", () => {
    const transcript = new LiveTranscript();
    hearLearner(transcript, { interimInputTranscription: { text: "I go" } });
    hearLearner(transcript, { interimInputTranscription: { text: "I go to work" } });
    expect(transcript.text).toBe("I go to work");
    hearLearner(transcript, { inputTranscription: { text: "I go to work by bus." } });
    expect(transcript.text).toBe("I go to work by bus.");
    expect(hearLearner(transcript, {})).toBe(false);
  });

  it("doesn't split a web address that comes in pieces", () => {
    const transcript = new LiveTranscript();
    for (const piece of ["Go to example.", "com.", "Then sign in."]) transcript.addFinished(piece);
    expect(transcript.text).toBe("Go to example.com. Then sign in.");
  });

  it("keeps a guess that was never finished when the call ends", () => {
    const transcript = new LiveTranscript();
    transcript.addFinished("Hello.");
    transcript.setGuess("How are");
    expect(transcript.text).toBe("Hello. How are");
    transcript.clear();
    expect(transcript.text).toBe("");
  });
});
