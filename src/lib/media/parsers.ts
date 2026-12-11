import type { MediaTranscriptSegmentDto } from "@/lib/media/types";

export interface ParsedYouTubeUrl {
  videoId: string;
  playlistId: string | null;
}

export interface ParsedRssEpisode {
  title: string;
  audioUrl: string | null;
  pubDate: string | null;
  durationSec: number | null;
  description: string;
  link: string | null;
}

export interface ParsedRssFeed {
  title: string;
  description: string;
  items: ParsedRssEpisode[];
}

export interface ParsedArticleContent {
  title: string;
  paragraphs: string[];
  text: string;
}

const YOUTUBE_HOSTS = new Set([
  "youtube.com",
  "www.youtube.com",
  "m.youtube.com",
  "music.youtube.com",
  "youtube-nocookie.com",
  "www.youtube-nocookie.com",
  "youtu.be",
  "www.youtu.be",
]);

const VALID_ID_REGEX = /^[A-Za-z0-9_-]{3,64}$/;

/**
 * Extracts YouTube videoId and optional playlistId from watch, short, shorts, live, or embed URLs.
 */
export function parseYouTubeUrl(input: string): ParsedYouTubeUrl | null {
  const trimmed = input.trim();
  if (!trimmed) return null;

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return null;
  }

  const host = parsed.hostname.toLowerCase();
  if (!YOUTUBE_HOSTS.has(host)) {
    return null;
  }

  const rawListId = parsed.searchParams.get("list")?.trim() || null;
  const playlistId =
    rawListId && VALID_ID_REGEX.test(rawListId) ? rawListId : null;

  let videoId: string | null = null;
  const segments = parsed.pathname.split("/").filter(Boolean);

  if (host === "youtu.be" || host === "www.youtu.be") {
    videoId = segments[0] ?? null;
  } else if (segments[0] === "watch") {
    videoId = parsed.searchParams.get("v")?.trim() ?? null;
  } else if (
    segments.length >= 2 &&
    (segments[0] === "shorts" ||
      segments[0] === "embed" ||
      segments[0] === "live" ||
      segments[0] === "v")
  ) {
    videoId = segments[1] ?? null;
  } else {
    videoId = parsed.searchParams.get("v")?.trim() ?? null;
  }

  if (!videoId || !VALID_ID_REGEX.test(videoId)) {
    return null;
  }

  return { videoId, playlistId };
}

const HTML_ENTITY_MAP: Record<string, string> = {
  "&amp;": "&",
  "&lt;": "<",
  "&gt;": ">",
  "&quot;": '"',
  "&#39;": "'",
  "&apos;": "'",
  "&nbsp;": " ",
  "&rsquo;": "'",
  "&lsquo;": "'",
  "&rdquo;": '"',
  "&ldquo;": '"',
  "&mdash;": "—",
  "&ndash;": "–",
};

function decodeEntities(raw: string): string {
  return raw
    .replace(
      /&(amp|lt|gt|quot|#39|apos|nbsp|rsquo|lsquo|rdquo|ldquo|mdash|ndash);/gi,
      (match) => HTML_ENTITY_MAP[match.toLowerCase()] ?? match,
    )
    .replace(/&#(\d+);/g, (_, dec) => {
      const code = Number.parseInt(dec, 10);
      return Number.isFinite(code) ? String.fromCharCode(code) : "";
    })
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) => {
      const code = Number.parseInt(hex, 16);
      return Number.isFinite(code) ? String.fromCharCode(code) : "";
    });
}

function unwrapCdata(raw: string): string {
  return raw.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/gi, "$1");
}

/**
 * Strips HTML/XML tags and normalizes whitespace while preserving readable text.
 */
export function stripHtmlToText(raw: string): string {
  const unwrapped = unwrapCdata(raw);
  const withoutTags = unwrapped
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]+>/g, " ");
  return decodeEntities(withoutTags).replace(/\s+/g, " ").trim();
}

/**
 * Parses `itunes:duration` strings (`"420"`, `"12:34"`, `"01:05:10"`) into total seconds.
 */
export function parseDurationToSeconds(
  raw: string | null | undefined,
): number | null {
  if (!raw) return null;
  const clean = stripHtmlToText(raw);
  if (!clean) return null;

  if (/^\d+$/.test(clean)) {
    const secs = Number.parseInt(clean, 10);
    return Number.isFinite(secs) && secs >= 0 ? secs : null;
  }

  const parts = clean.split(":").map((part) => Number.parseInt(part.trim(), 10));
  if (parts.some((n) => !Number.isFinite(n) || n < 0)) {
    return null;
  }

  if (parts.length === 2) {
    return parts[0] * 60 + parts[1];
  }
  if (parts.length === 3) {
    return parts[0] * 3600 + parts[1] * 60 + parts[2];
  }
  return null;
}

function extractTagContent(block: string, tagNames: string[]): string | null {
  for (const tagName of tagNames) {
    const escaped = tagName.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const regex = new RegExp(
      `<${escaped}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/${escaped}>`,
      "i",
    );
    const match = regex.exec(block);
    if (match?.[1] !== undefined) {
      const cleaned = stripHtmlToText(match[1]);
      if (cleaned) return cleaned;
    }
  }
  return null;
}

function extractAudioEnclosureUrl(itemBlock: string): string | null {
  const enclosureRegex = /<enclosure\b([^>]*)>/gi;
  for (const match of itemBlock.matchAll(enclosureRegex)) {
    const attrs = match[1] ?? "";
    const urlMatch = /\burl\s*=\s*["']([^"']+)["']/i.exec(attrs);
    if (urlMatch?.[1]) {
      return decodeEntities(urlMatch[1].trim());
    }
  }

  const mediaMatch =
    /<media:content\b[^>]*\burl\s*=\s*["']([^"']+)["'][^>]*>/i.exec(itemBlock);
  if (mediaMatch?.[1]) {
    return decodeEntities(mediaMatch[1].trim());
  }

  return null;
}

/**
 * Parses an RSS 2.0 podcast XML feed into channel metadata and episodes.
 */
export function parseRssXmlFeed(xml: string): ParsedRssFeed {
  const channelMatch = /<channel\b[^>]*>([\s\S]*?)<\/channel>/i.exec(xml);
  const channelContent = channelMatch?.[1] ?? xml;

  // Strip <item> and <image> blocks before reading channel-level metadata so item titles never shadow channel title.
  const channelHeader = channelContent
    .replace(/<item\b[\s\S]*?<\/item>/gi, "")
    .replace(/<image\b[\s\S]*?<\/image>/gi, "");

  const title = extractTagContent(channelHeader, ["title"]) ?? "Podcast Feed";
  const description =
    extractTagContent(channelHeader, ["description", "itunes:summary"]) ?? "";

  const items: ParsedRssEpisode[] = [];
  const itemRegex = /<item\b[^>]*>([\s\S]*?)<\/item>/gi;

  for (const match of channelContent.matchAll(itemRegex)) {
    const block = match[1] ?? "";
    const itemTitle = extractTagContent(block, ["title"]) ?? "Untitled Episode";
    const audioUrl = extractAudioEnclosureUrl(block);
    const pubDate = extractTagContent(block, ["pubDate", "dc:date"]);
    const durationRaw = extractTagContent(block, ["itunes:duration", "duration"]);
    const itemDesc =
      extractTagContent(block, [
        "description",
        "itunes:summary",
        "content:encoded",
      ]) ?? "";
    const link = extractTagContent(block, ["link"]);

    items.push({
      title: itemTitle,
      audioUrl,
      pubDate,
      durationSec: parseDurationToSeconds(durationRaw),
      description: itemDesc,
      link,
    });
  }

  return { title, description, items };
}

/**
 * Extracts readable article title and paragraphs from raw HTML for Reader Mode ingestion.
 */
export function extractArticleFromHtml(
  html: string,
  fallbackUrl?: string,
): ParsedArticleContent {
  const ogTitle =
    /<meta\b[^>]*property=["']og:title["'][^>]*content=["']([^"']+)["'][^>]*>/i.exec(
      html,
    )?.[1] ??
    /<meta\b[^>]*content=["']([^"']+)["'][^>]*property=["']og:title["'][^>]*>/i.exec(
      html,
    )?.[1];

  const h1Title = extractTagContent(html, ["h1"]);
  const docTitle = extractTagContent(html, ["title"]);

  let fallbackHost = "Imported Article";
  if (fallbackUrl) {
    try {
      fallbackHost = `Article from ${new URL(fallbackUrl).hostname}`;
    } catch {
      fallbackHost = "Imported Article";
    }
  }

  const title =
    (ogTitle ? stripHtmlToText(ogTitle) : null) ||
    h1Title ||
    docTitle ||
    fallbackHost;

  const mainRegion =
    /<article\b[^>]*>([\s\S]*?)<\/article>/i.exec(html)?.[1] ??
    /<main\b[^>]*>([\s\S]*?)<\/main>/i.exec(html)?.[1] ??
    /<body\b[^>]*>([\s\S]*?)<\/body>/i.exec(html)?.[1] ??
    html;

  const cleanedRegion = mainRegion
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<nav[\s\S]*?<\/nav>/gi, " ")
    .replace(/<footer[\s\S]*?<\/footer>/gi, " ")
    .replace(/<aside[\s\S]*?<\/aside>/gi, " ");

  const paragraphs: string[] = [];
  for (const match of cleanedRegion.matchAll(/<p\b[^>]*>([\s\S]*?)<\/p>/gi)) {
    const text = stripHtmlToText(match[1] ?? "");
    if (text.length >= 25) {
      paragraphs.push(text);
    }
  }

  if (paragraphs.length === 0) {
    const plain = stripHtmlToText(cleanedRegion);
    const chunks = plain
      .split(/(?<=[.!?])\s+/)
      .reduce<string[]>((acc, sentence) => {
        const last = acc[acc.length - 1];
        if (!last || last.length >= 160) {
          acc.push(sentence.trim());
        } else {
          acc[acc.length - 1] = `${last} ${sentence.trim()}`;
        }
        return acc;
      }, [])
      .filter((chunk) => chunk.length >= 15);
    paragraphs.push(...chunks.slice(0, 12));
  }

  return {
    title,
    paragraphs: paragraphs.slice(0, 14),
    text: paragraphs.slice(0, 14).join("\n\n"),
  };
}

/**
 * Parses YouTube XML timedtext captions (`<text start="..." dur="...">...`) into transcript segments.
 */
export function parseYouTubeCaptionsXml(xml: string): MediaTranscriptSegmentDto[] {
  const segments: MediaTranscriptSegmentDto[] = [];
  const regex =
    /<text\b[^>]*\bstart=["']([^"']+)["'](?:[^>]*\bdur=["']([^"']+)["'])?[^>]*>([\s\S]*?)<\/text>/gi;

  let index = 0;
  for (const match of xml.matchAll(regex)) {
    const startSec = Number.parseFloat(match[1] ?? "0");
    const durSec = Number.parseFloat(match[2] ?? "4");
    const textEn = stripHtmlToText(match[3] ?? "");
    if (!textEn) continue;

    const safeStart = Number.isFinite(startSec) ? Math.max(0, startSec) : index * 5;
    const safeDur = Number.isFinite(durSec) && durSec > 0 ? durSec : 4;
    segments.push({
      id: `seg-${index + 1}`,
      segmentIndex: index,
      startSec: Math.round(safeStart * 10) / 10,
      endSec: Math.round((safeStart + safeDur) * 10) / 10,
      textEn,
      translationAr: null,
      vocabHighlights: [],
    });
    index += 1;
  }

  return segments;
}

/**
 * Splits raw transcript or article prose into evenly timed `MediaTranscriptSegmentDto[]` segments.
 */
export function buildSegmentsFromText(
  rawText: string,
  totalDurationSec?: number | null,
): MediaTranscriptSegmentDto[] {
  const normalized = rawText.replace(/\r\n/g, "\n").trim();
  if (!normalized) return [];

  const blocks = normalized
    .split(/\n+/)
    .map((line) => line.trim())
    .filter(Boolean);

  const chunks: string[] = [];
  for (const block of blocks) {
    if (block.length <= 220) {
      chunks.push(block);
      continue;
    }
    const sentences = block.split(/(?<=[.!?])\s+/).filter(Boolean);
    let buffer = "";
    for (const sentence of sentences) {
      if (buffer && buffer.length + sentence.length > 200) {
        chunks.push(buffer.trim());
        buffer = sentence;
      } else {
        buffer = buffer ? `${buffer} ${sentence}` : sentence;
      }
    }
    if (buffer.trim()) {
      chunks.push(buffer.trim());
    }
  }

  const totalWords = chunks.reduce(
    (sum, chunk) => sum + chunk.split(/\s+/).filter(Boolean).length,
    0,
  );
  const estimatedDuration =
    totalDurationSec && totalDurationSec > 0
      ? totalDurationSec
      : Math.max(chunks.length * 6, Math.round(totalWords * 0.45));

  let cursor = 0;
  return chunks.slice(0, 24).map((textEn, idx) => {
    const wordCount = Math.max(3, textEn.split(/\s+/).filter(Boolean).length);
    const ratio = totalWords > 0 ? wordCount / totalWords : 1 / chunks.length;
    const span = Math.max(3, Math.round(estimatedDuration * ratio));
    const startSec = cursor;
    const endSec = cursor + span;
    cursor = endSec;
    return {
      id: `seg-${idx + 1}`,
      segmentIndex: idx,
      startSec,
      endSec,
      textEn,
      translationAr: null,
      vocabHighlights: [],
    };
  });
}
