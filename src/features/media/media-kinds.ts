import { AudioLines, FileText, Headphones, PlayCircle, type LucideIcon } from "lucide-react";
import type { MediaKind } from "@/lib/media/playback";

export const MEDIA_KINDS: Record<MediaKind, { label: string; plural: string; Icon: LucideIcon }> = {
  video: { label: "Video", plural: "Videos", Icon: PlayCircle },
  podcast: { label: "Podcast", plural: "Podcasts", Icon: Headphones },
  article: { label: "Article", plural: "Articles", Icon: FileText },
  drill: { label: "Audio drill", plural: "Drills", Icon: AudioLines },
};
