import type { AccentPreference, CefrLevel } from "@/lib/types/domain";

export interface MediaTranscriptSegmentDto {
  id: string;
  segmentIndex: number;
  startSec: number;
  endSec: number;
  textEn: string;
  translationAr?: string | null;
  vocabHighlights?: string[];
}

export interface MediaQuizQuestionDto {
  id: string;
  type: "comprehension" | "gap_fill" | "vocab";
  question: string;
  options: string[];
  correctIndex: number;
  explanationAr: string;
}

export interface MediaItemDto {
  id: string;
  title: string;
  sourceType: "youtube" | "podcast" | "article";
  sourceUrl: string | null;
  youtubeVideoId?: string | null;
  audioUrl?: string | null;
  durationSec?: number | null;
  cefrLevel: CefrLevel;
  accent?: AccentPreference | "Global";
  creatorName?: string;
  tags: string[];
  thumbnailUrl?: string | null;
  segments: MediaTranscriptSegmentDto[];
  comprehensionCheck?: MediaQuizQuestionDto[];
  createdAt: string;
}

export interface PodcastFeedSource {
  id: string;
  title: string;
  accent: "US" | "UK" | "US/CA";
  cefrRange: string;
  focus: string;
  rssUrl: string;
}

export interface YouTubeChannelSource {
  id: string;
  name: string;
  handle: string;
  accent: "US" | "UK" | "AU" | "Global";
  cefrRange: string;
  bestUsedFor: string;
  sampleVideoId: string;
}

export interface ShadowingEvaluationResult {
  score: number;
  stressFeedbackAr: string;
  connectedSpeechFeedbackAr: string;
  intonationFeedbackAr: string;
  mispronouncedWords: Array<{
    word: string;
    targetIpa: string;
    tipAr: string;
  }>;
  detectedWeakSound?: {
    phonemeOrPattern: string;
    exampleWord: string;
    tipAr: string;
  };
}
