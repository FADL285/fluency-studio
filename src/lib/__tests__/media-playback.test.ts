import { describe, expect, it } from "vitest";
import { lessonDurationSec, lineAt, mediaKind, playbackSource, readYoutubeMessage } from "@/lib/media/playback";

describe("playbackSource", () => {
  it("plays the video only when the lesson is about what the video says", () => {
    const video = { youtubeVideoId: "abc", audioUrl: null };
    expect(playbackSource({ ...video, tags: ["youtube", "imported"] })).toBe("video");
    expect(playbackSource({ ...video, tags: ["youtube", "sample-fallback"] })).toBe("voice");
    expect(playbackSource({ ...video, tags: ["us-accent"] })).toBe("voice");
    expect(playbackSource({ audioUrl: "https://x.test/a.mp3", tags: ["podcast", "imported"] })).toBe("audio");
    expect(playbackSource({ audioUrl: null, tags: ["article", "imported"] })).toBe("voice");
  });
});

describe("mediaKind", () => {
  it("calls our own lines a drill, even beside a video or under a podcast's name", () => {
    expect(mediaKind({ sourceType: "youtube", tags: ["imported"] })).toBe("video");
    expect(mediaKind({ sourceType: "youtube", tags: ["sample-fallback"] })).toBe("drill");
    expect(mediaKind({ sourceType: "podcast", tags: ["imported"] })).toBe("podcast");
    expect(mediaKind({ sourceType: "podcast", tags: ["bbc"] })).toBe("drill");
    expect(mediaKind({ sourceType: "podcast", tags: ["sample-fallback"], audioUrl: "https://x.test/a.mp3" })).toBe("podcast");
    expect(mediaKind({ sourceType: "article", tags: ["article"] })).toBe("article");
  });
});

describe("lessonDurationSec", () => {
  const segments = [{ endSec: 12 }, { endSec: 78 }];
  it("ends a lesson read by the voice with its last line", () => {
    expect(lessonDurationSec({ youtubeVideoId: "abc", tags: ["movies"], durationSec: 210, segments })).toBe(78);
    expect(lessonDurationSec({ audioUrl: "https://x.test/a.mp3", tags: ["imported"], durationSec: 210, segments })).toBe(210);
    expect(lessonDurationSec({ tags: [], durationSec: null, segments: [] })).toBe(30);
  });
});

describe("lineAt", () => {
  const lines = [{ startSec: 2 }, { startSec: 10 }, { startSec: 20 }];
  it("stays on a line through the pause after it, instead of going back to the first", () => {
    expect([0, 2, 9, 10, 19.9, 500].map((sec) => lineAt(lines, sec))).toEqual([0, 0, 0, 1, 1, 2]);
    expect(lineAt([], 5)).toBe(0);
  });
});

describe("readYoutubeMessage", () => {
  const nothing = { playerState: null, timeSec: null, durationSec: null };
  it("reads each message shape and ignores the rest", () => {
    expect(readYoutubeMessage(JSON.stringify({ event: "onStateChange", info: 1 }))).toEqual({ ...nothing, playerState: 1 });
    expect(
      readYoutubeMessage(JSON.stringify({ event: "infoDelivery", info: { playerState: 2, currentTime: 4.5, duration: 90 } })),
    ).toEqual({ playerState: 2, timeSec: 4.5, durationSec: 90 });
    expect(readYoutubeMessage(JSON.stringify({ event: "onReady", info: null }))).toEqual(nothing);
    expect(readYoutubeMessage("not json")).toEqual(nothing);
    expect(readYoutubeMessage("null")).toEqual(nothing);
  });
});
