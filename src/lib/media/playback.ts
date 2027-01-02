import type { MediaItemDto, MediaTranscriptSegmentDto } from "./types";

/**
 * What Play plays: the video when the lesson's text is what the video says, the episode's audio, or
 * the device voice reading the lines. Our own drills and sample lessons only sit next to a video.
 */
export function playbackSource(
  item: Pick<MediaItemDto, "youtubeVideoId" | "audioUrl" | "tags">,
): "video" | "audio" | "voice" {
  if (item.youtubeVideoId && item.tags.includes("imported")) return "video";
  return item.audioUrl ? "audio" : "voice";
}

export type MediaKind = "video" | "podcast" | "article" | "drill";

/**
 * What a lesson is called in lists. A video or podcast lesson is about its own recording. A drill
 * is lines of ours that the device voice reads, even when a video on the same topic comes with it.
 */
export function mediaKind(item: Pick<MediaItemDto, "sourceType" | "tags" | "audioUrl">): MediaKind {
  if (item.sourceType === "article") return "article";
  // An episode without a description gets sample lines, but Play still plays the episode.
  if (item.audioUrl) return "podcast";
  if (!item.tags.includes("imported")) return "drill";
  return item.sourceType === "youtube" ? "video" : "podcast";
}

/** How long Play lasts: the recording's length, or up to the last line when the voice reads them. */
export function lessonDurationSec(
  item: Pick<MediaItemDto, "youtubeVideoId" | "audioUrl" | "tags" | "durationSec"> & {
    segments: Pick<MediaTranscriptSegmentDto, "endSec">[];
  },
): number {
  const linesEndSec = item.segments.at(-1)?.endSec ?? 0;
  if (playbackSource(item) === "voice" && linesEndSec > 0) return linesEndSec;
  return Math.max(linesEndSec, item.durationSec ?? 0, 30);
}

/** The line being said at `sec`. In a pause between two lines it is still the one before. */
export function lineAt(segments: Pick<MediaTranscriptSegmentDto, "startSec">[], sec: number): number {
  return Math.max(0, segments.findLastIndex(({ startSec }) => startSec <= sec));
}

const numberOrNull = (value: unknown): number | null => (typeof value === "number" ? value : null);

/** Reads a message of the embedded YouTube player. What the message doesn't say is null. */
export function readYoutubeMessage(data: unknown): {
  playerState: number | null;
  timeSec: number | null;
  durationSec: number | null;
} {
  let message;
  try {
    message = typeof data === "string" ? JSON.parse(data) : data;
  } catch {
    message = null;
  }
  // The state comes alone after a change, and inside the details at other times.
  const info = message?.event === "onStateChange" ? { playerState: message.info } : message?.info;
  return {
    playerState: numberOrNull(info?.playerState),
    timeSec: numberOrNull(info?.currentTime),
    durationSec: numberOrNull(info?.duration),
  };
}
