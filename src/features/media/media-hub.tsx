"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { motion, useReducedMotion } from "motion/react";
import {
  CheckCircle2,
  Clock,
  Headphones,
  Loader2,
  Mic,
  PlayCircle,
  Plus,
  Radio,
  RefreshCw,
  Rss,
  Search,
  Sparkles,
  Tv,
} from "lucide-react";
import { toast } from "sonner";
import { ArText, EnText } from "@/components/layout/bidi-text";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  Drawer,
  DrawerContent,
  DrawerDescription,
  DrawerFooter,
  DrawerHeader,
  DrawerTitle,
} from "@/components/ui/drawer";
import { Input } from "@/components/ui/input";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { lessonDurationSec, mediaKind, type MediaKind } from "@/lib/media/playback";
import type {
  MediaItemDto,
  PodcastFeedSource,
  YouTubeChannelSource,
} from "@/lib/media/types";
import type { AccentPreference, CefrLevel } from "@/lib/types/domain";
import { cn } from "@/lib/utils";
import { MEDIA_KINDS } from "./media-kinds";

type MediaTypeFilter = "all" | MediaKind;
type ImportSourceMode = "youtube" | "podcast" | "article";

const CEFR_OPTIONS: CefrLevel[] = ["B1", "B2", "C1", "C2"];
const ACCENT_OPTIONS: AccentPreference[] = ["US", "UK"];

function formatDuration(seconds?: number | null): string {
  if (!seconds || seconds <= 0) return "3m drill";
  const mins = Math.floor(seconds / 60);
  const secs = Math.round(seconds % 60);
  return `${mins}:${String(secs).padStart(2, "0")}`;
}

export interface MediaHubProps {
  initialItems: MediaItemDto[];
  podcastFeeds: PodcastFeedSource[];
  youtubeChannels: YouTubeChannelSource[];
  initialSubscribedFeedIds?: string[];
  /** Opened from Speak: each lesson opens on Shadowing. */
  shadowing?: boolean;
}

export function MediaHub({
  initialItems,
  podcastFeeds,
  youtubeChannels,
  initialSubscribedFeedIds = [],
  shadowing = false,
}: MediaHubProps) {
  const router = useRouter();
  const prefersReducedMotion = useReducedMotion();

  const [items, setItems] = React.useState<MediaItemDto[]>(initialItems);
  const [subscribedFeedIds, setSubscribedFeedIds] = React.useState<string[]>(
    initialSubscribedFeedIds,
  );
  // router.refresh() after an add sends a fresh server catalog: show it, not the first one.
  const [syncedItems, setSyncedItems] = React.useState(initialItems);
  if (syncedItems !== initialItems) {
    setSyncedItems(initialItems);
    setItems(initialItems);
    setSubscribedFeedIds(initialSubscribedFeedIds);
  }
  const [filterType, setFilterType] = React.useState<MediaTypeFilter>("all");
  const [searchQuery, setSearchQuery] = React.useState("");
  const [loadingList, setLoadingList] = React.useState(false);

  // Import Drawer state
  const [drawerOpen, setDrawerOpen] = React.useState(false);
  const [importMode, setImportMode] =
    React.useState<ImportSourceMode>("youtube");
  const [importUrl, setImportUrl] = React.useState("");
  const [importTitle, setImportTitle] = React.useState("");
  const [importTranscript, setImportTranscript] = React.useState("");
  const [importCefr, setImportCefr] = React.useState<CefrLevel>("B2");
  const [importAccent, setImportAccent] =
    React.useState<AccentPreference>("US");
  const [importing, setImporting] = React.useState(false);
  const [busySourceId, setBusySourceId] = React.useState<string | null>(null);

  const refreshMedia = React.useCallback(async () => {
    setLoadingList(true);
    try {
      const response = await fetch("/api/media");
      if (!response.ok) {
        throw new Error("Could not refresh media library.");
      }
      const data = (await response.json()) as {
        items?: MediaItemDto[];
        subscribedFeedIds?: string[];
      };
      if (Array.isArray(data.items)) {
        setItems(data.items);
      }
      if (Array.isArray(data.subscribedFeedIds)) {
        setSubscribedFeedIds(data.subscribedFeedIds);
      }
    } catch {
      toast.error("Could not refresh media items right now.");
    } finally {
      setLoadingList(false);
    }
  }, []);

  const filteredItems = React.useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return items.filter((item) => {
      if (filterType !== "all" && mediaKind(item) !== filterType) {
        return false;
      }
      if (!q) return true;
      const haystack = [
        item.title,
        item.creatorName ?? "",
        ...item.tags,
        ...item.segments.map((s) => s.textEn),
      ]
        .join(" ")
        .toLowerCase();
      return haystack.includes(q);
    });
  }, [items, filterType, searchQuery]);

  const counts = React.useMemo(() => {
    const total = { all: items.length, video: 0, podcast: 0, article: 0, drill: 0 };
    for (const item of items) total[mediaKind(item)] += 1;
    return total;
  }, [items]);
  // A kind without lessons would only take room on a phone.
  const filters = (["all", "video", "podcast", "article", "drill"] as const).filter(
    (kind) => kind === "all" || kind === filterType || counts[kind] > 0,
  );


  const handleImportSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (importing) return;

    const cleanUrl = importUrl.trim();
    const cleanText = importTranscript.trim();
    if (!cleanUrl && cleanText.length < 10) {
      toast.error("Paste a URL or at least a couple of English sentences.");
      return;
    }

    setImporting(true);
    try {
      const response = await fetch("/api/media", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          url: cleanUrl || undefined,
          sourceType: importMode,
          title: importTitle.trim() || undefined,
          transcriptText: cleanText || undefined,
          cefrLevel: importCefr,
          accent: importAccent,
        }),
      });

      const body = (await response.json().catch(() => null)) as {
        item?: MediaItemDto;
        error?: string;
      } | null;

      if (!response.ok || !body?.item) {
        toast.error(body?.error || "Could not import this media source.");
        return;
      }

      setItems((prev) => [body.item!, ...prev]);
      setDrawerOpen(false);
      setImportUrl("");
      setImportTitle("");
      setImportTranscript("");
      toast.success("Imported! Opening your lesson…");
      // The library list is server-rendered and kept in the router cache: drop it first.
      router.refresh();
      router.push(`/media/${body.item.id}${shadowing ? "?mode=shadowing" : ""}`);
    } catch {
      toast.error("Network error while importing media.");
    } finally {
      setImporting(false);
    }
  };

  const handleSubscribePodcast = async (feed: PodcastFeedSource) => {
    if (busySourceId) return;
    setBusySourceId(feed.id);
    try {
      const response = await fetch("/api/media", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          feedId: feed.id,
          url: feed.rssUrl,
          sourceType: "podcast",
          accent: feed.accent === "UK" ? "UK" : "US",
        }),
      });

      const body = (await response.json().catch(() => null)) as {
        item?: MediaItemDto;
        error?: string;
      } | null;

      if (!response.ok || !body?.item) {
        toast.error(body?.error || `Could not load ${feed.title}.`);
        return;
      }

      setItems((prev) => [body.item!, ...prev]);
      setSubscribedFeedIds((prev) =>
        prev.includes(feed.id) ? prev : [...prev, feed.id],
      );
      router.refresh();
      toast.success(`Subscribed & loaded latest drill from ${feed.title}!`);
    } catch {
      toast.error("Network error while loading podcast feed.");
    } finally {
      setBusySourceId(null);
    }
  };

  const handleLoadYouTubeSample = async (channel: YouTubeChannelSource) => {
    if (busySourceId) return;
    setBusySourceId(channel.id);
    try {
      const response = await fetch("/api/media", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          channelId: channel.id,
          url: `https://www.youtube.com/watch?v=${channel.sampleVideoId}`,
          sourceType: "youtube",
          accent:
            channel.accent === "UK"
              ? "UK"
              : channel.accent === "Global"
                ? "Global"
                : "US",
        }),
      });

      const body = (await response.json().catch(() => null)) as {
        item?: MediaItemDto;
        error?: string;
      } | null;

      if (!response.ok || !body?.item) {
        toast.error(body?.error || `Could not load ${channel.name}.`);
        return;
      }

      setItems((prev) => [body.item!, ...prev]);
      router.refresh();
      toast.success(`Loaded ${channel.name} sample into your library!`);
    } catch {
      toast.error("Network error while loading channel sample.");
    } finally {
      setBusySourceId(null);
    }
  };

  const motionProps = (delayIdx: number) =>
    prefersReducedMotion
      ? {}
      : {
          initial: { opacity: 0, y: 10 },
          animate: { opacity: 1, y: 0 },
          transition: { duration: 0.28, delay: delayIdx * 0.05 },
        };

  return (
    <div data-page-actions="true" className="mx-auto flex max-w-5xl flex-col gap-7">
      {/* Editorial Header */}
      <motion.header
        {...motionProps(0)}
        className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between"
      >
        <div className="space-y-1.5">
          <h1 className="font-display text-2xl font-bold tracking-tight text-ink sm:text-3xl">
            {shadowing ? "Shadowing" : "Media"}
          </h1>
          <ArText as="p" className="text-sm text-ink-muted">
            {shadowing
              ? "اختار درس: هتسمع كل جملة، تقلّدها بصوتك، وتقارن نفسك بيها."
              : "اختار درس: اسمعه من غير ما تقرأ، وبعدها اكتب اللي سمعته أو قلّده بصوتك."}
          </ArText>
        </div>

        <div className="flex shrink-0 flex-wrap items-center gap-2">
          <Button
            variant="outline"
            size="md"
            onClick={() => void refreshMedia()}
            disabled={loadingList}
            aria-label="Refresh media library"
          >
            <RefreshCw
              className={cn("size-4", loadingList && "animate-spin")}
              aria-hidden="true"
            />
            Refresh
          </Button>
          <Button
            variant="primary"
            size="md"
            onClick={() => setDrawerOpen(true)}
            className="gap-2"
          >
            <Plus className="size-4" aria-hidden="true" />
            Add a lesson
          </Button>
        </div>
      </motion.header>

      {/* Filter Tabs + Search */}
      <motion.section {...motionProps(1)} className="space-y-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <Tabs
            value={filterType}
            onValueChange={(next) => setFilterType(next as MediaTypeFilter)}
          >
            <TabsList aria-label="Filter lessons by kind">
              {filters.map((kind) => (
                <TabsTrigger key={kind} value={kind} className="flex-auto gap-1 px-2 sm:px-3.5">
                  {kind === "all" ? "All" : MEDIA_KINDS[kind].plural}
                  <span className="text-xs tabular-nums">{counts[kind]}</span>
                </TabsTrigger>
              ))}
            </TabsList>
          </Tabs>

          <div className="relative w-full sm:max-w-xs">
            <Search
              className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-ink-muted"
              aria-hidden="true"
            />
            <Input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search lessons, tags, or lines..."
              aria-label="Search media library"
              className="pl-10"
            />
          </div>
        </div>

        {/* Media Cards Grid */}
        {filteredItems.length === 0 ? (
          <Card className="p-8 text-center">
            <p className="text-sm font-medium text-ink">
              No media lessons match this filter yet.
            </p>
            <ArText as="p" className="mt-1 text-xs text-ink-muted text-center">
              جرّب تغير الفلتر أو استورد فيديو يوتيوب أو مقالة جديدة من فوق.
            </ArText>
          </Card>
        ) : (
          <div className="grid gap-4 md:grid-cols-2">
            {filteredItems.map((item) => {
              const { label, Icon } = MEDIA_KINDS[mediaKind(item)];
              const listen = { href: `/media/${item.id}`, label: "Listen", Icon: Headphones };
              const shadow = { href: `/media/${item.id}?mode=shadowing`, label: "Shadowing", Icon: Mic };
              const [main, other] = shadowing ? [shadow, listen] : [listen, shadow];
              return (
                <Card
                  key={item.id}
                  interactive
                  className="flex flex-col justify-between overflow-hidden"
                >
                  <CardHeader className="pb-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <Badge variant="primary" className="gap-1">
                          <Icon className="size-3" aria-hidden="true" />
                          {label}
                        </Badge>
                        <Badge variant="mono">{item.cefrLevel}</Badge>
                        {item.accent ? (
                          <Badge variant="outline">{item.accent}</Badge>
                        ) : null}
                      </div>

                      <span className="inline-flex items-center gap-1 font-mono text-xs text-ink-muted">
                        <Clock className="size-3" aria-hidden="true" />
                        {formatDuration(lessonDurationSec(item))}
                      </span>
                    </div>

                    <CardTitle className="mt-2 text-lg leading-snug">
                      <EnText>{item.title}</EnText>
                    </CardTitle>
                    <CardDescription className="text-xs">
                      {item.creatorName ?? "Curated Lesson"} ·{" "}
                      {item.segments.length} lines
                    </CardDescription>
                  </CardHeader>

                  <CardContent className="flex flex-col gap-4 pt-0">
                    {item.segments[0]?.textEn ? (
                      <EnText
                        as="p"
                        className="rounded-xl border border-border bg-surface-muted/55 px-3 py-2 text-xs text-ink-muted leading-relaxed"
                      >
                        <span className="line-clamp-2">“{item.segments[0].textEn}”</span>
                      </EnText>
                    ) : null}

                    <div className="grid grid-cols-2 gap-2">
                      <Link
                        href={main.href}
                        aria-label={`${main.label}: ${item.title}`}
                        className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-primary px-3 py-2 text-sm font-semibold text-primary-foreground shadow-2xs transition-colors hover:bg-primary-hover"
                      >
                        <main.Icon className="size-4" aria-hidden="true" />
                        {main.label}
                      </Link>
                      <Link
                        href={other.href}
                        aria-label={`${other.label}: ${item.title}`}
                        className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-border-strong bg-surface px-3 py-2 text-sm font-semibold text-ink transition-colors hover:bg-surface-muted"
                      >
                        <other.Icon className="size-4" aria-hidden="true" />
                        {other.label}
                      </Link>
                    </div>
                  </CardContent>
                </Card>
              );
            })}
          </div>
        )}
      </motion.section>

      {/* Curated Podcast RSS Directory */}
      <motion.section {...motionProps(2)} className="space-y-4">
        <div className="flex flex-wrap items-end justify-between gap-2 border-t border-border pt-6">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <Rss className="size-4 text-primary" aria-hidden="true" />
              <h2 className="font-display text-xl font-bold tracking-tight text-ink">
                Curated Podcast RSS Subscriptions
              </h2>
              <Badge variant="mono">{podcastFeeds.length} feeds</Badge>
            </div>
            <p className="text-xs text-ink-muted">
              1-click subscribe &amp; pull the latest episode into your
              Listening Ladder + Dictation Lab.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-3">
          {podcastFeeds.map((feed) => {
            const isSubscribed = subscribedFeedIds.includes(feed.id);
            const isBusy = busySourceId === feed.id;
            return (
              <Card
                key={feed.id}
                className="flex min-w-0 flex-col justify-between p-4"
              >
                <div className="min-w-0 space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-1.5">
                    <Badge variant="outline" className="font-mono text-[11px]">
                      {feed.accent} · {feed.cefrRange}
                    </Badge>
                    {isSubscribed ? (
                      <Badge variant="success" className="gap-1 text-[11px]">
                        <CheckCircle2 className="size-3" aria-hidden="true" />
                        Subscribed
                      </Badge>
                    ) : null}
                  </div>
                  <h3 className="font-display text-base font-semibold text-ink">
                    <EnText>{feed.title}</EnText>
                  </h3>
                  <p className="text-xs text-ink-muted leading-relaxed">
                    {feed.focus}
                  </p>
                  <p
                    className="truncate font-mono text-[11px] text-ink-muted/80"
                    title={feed.rssUrl}
                  >
                    {feed.rssUrl}
                  </p>
                </div>

                <Button
                  type="button"
                  variant={isSubscribed ? "secondary" : "outline"}
                  size="sm"
                  disabled={Boolean(busySourceId)}
                  onClick={() => void handleSubscribePodcast(feed)}
                  className="mt-4 w-full justify-center"
                >
                  {isBusy ? (
                    <>
                      <Loader2
                        className="size-3.5 animate-spin"
                        aria-hidden="true"
                      />
                      Loading Episode…
                    </>
                  ) : (
                    <>
                      <Radio className="size-3.5" aria-hidden="true" />
                      {isSubscribed ? "Load Latest Episode" : "Load Sample / Subscribe"}
                    </>
                  )}
                </Button>
              </Card>
            );
          })}
        </div>
      </motion.section>

      {/* Trusted YouTube Channels Directory */}
      <motion.section {...motionProps(3)} className="space-y-4">
        <div className="flex flex-wrap items-end justify-between gap-2 border-t border-border pt-6">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <Tv className="size-4 text-primary" aria-hidden="true" />
              <h2 className="font-display text-xl font-bold tracking-tight text-ink">
                Trusted YouTube Immersion Channels
              </h2>
              <Badge variant="mono">{youtubeChannels.length} channels</Badge>
            </div>
            <p className="text-xs text-ink-muted">
              Verified pronunciation, fast-speech, movie dialogue &amp; IELTS
              creators ready for 1-click import.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-3">
          {youtubeChannels.map((channel) => {
            const isBusy = busySourceId === channel.id;
            return (
              <Card
                key={channel.id}
                className="flex min-w-0 flex-col justify-between p-4"
              >
                <div className="min-w-0 space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-1.5">
                    <Badge variant="primary" className="font-mono text-[11px]">
                      {channel.accent} · {channel.cefrRange}
                    </Badge>
                    <span className="font-mono text-[11px] text-ink-muted">
                      {channel.handle}
                    </span>
                  </div>
                  <h3 className="font-display text-base font-semibold text-ink">
                    <EnText>{channel.name}</EnText>
                  </h3>
                  <p className="text-xs text-ink-muted leading-relaxed">
                    {channel.bestUsedFor}
                  </p>
                </div>

                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={Boolean(busySourceId)}
                  onClick={() => void handleLoadYouTubeSample(channel)}
                  className="mt-4 w-full justify-center"
                >
                  {isBusy ? (
                    <>
                      <Loader2
                        className="size-3.5 animate-spin"
                        aria-hidden="true"
                      />
                      Importing Clip…
                    </>
                  ) : (
                    <>
                      <PlayCircle className="size-3.5" aria-hidden="true" />
                      Load Sample Clip
                    </>
                  )}
                </Button>
              </Card>
            );
          })}
        </div>
      </motion.section>

      {/* Import Media Drawer */}
      <Drawer open={drawerOpen} onOpenChange={setDrawerOpen}>
        <DrawerContent>
          <form onSubmit={(e) => void handleImportSubmit(e)}>
            <DrawerHeader>
              <div className="flex items-center gap-2">
                <Badge variant="primary" className="gap-1">
                  <Sparkles className="size-3" aria-hidden="true" />
                  Ingest External Content
                </Badge>
              </div>
              <DrawerTitle>Import YouTube, Podcast RSS, or Article</DrawerTitle>
              <DrawerDescription>
                Paste any URL or raw English transcript to get a lesson
                with listening, dictation, a quiz and shadowing.
              </DrawerDescription>
            </DrawerHeader>

            <div className="space-y-4 pb-2">
              <div className="space-y-1.5">
                <span className="text-xs font-semibold uppercase tracking-wider text-ink-muted">
                  Source Type
                </span>
                <div className="grid grid-cols-3 gap-2">
                  {(
                    [
                      { id: "youtube", label: "YouTube" },
                      { id: "podcast", label: "Podcast RSS" },
                      { id: "article", label: "Article / Text" },
                    ] as const
                  ).map((mode) => (
                    <button
                      key={mode.id}
                      type="button"
                      aria-pressed={importMode === mode.id}
                      onClick={() => setImportMode(mode.id)}
                      className={cn(
                        "min-h-11 cursor-pointer rounded-xl border px-3 py-2 text-xs font-semibold transition-colors",
                        importMode === mode.id
                          ? "border-primary bg-primary-soft text-primary"
                          : "border-border bg-surface-muted text-ink-muted hover:text-ink",
                      )}
                    >
                      {mode.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="media-import-url"
                  className="text-xs font-semibold uppercase tracking-wider text-ink-muted"
                >
                  Source URL (Optional if pasting text)
                </label>
                <Input
                  id="media-import-url"
                  type="url"
                  value={importUrl}
                  onChange={(e) => setImportUrl(e.target.value)}
                  placeholder={
                    importMode === "youtube"
                      ? "https://www.youtube.com/watch?v=..."
                      : importMode === "podcast"
                        ? "https://feed.syntax.fm/rss"
                        : "https://learnenglish.britishcouncil.org/..."
                  }
                />
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="media-import-title"
                  className="text-xs font-semibold uppercase tracking-wider text-ink-muted"
                >
                  Custom Title (Optional)
                </label>
                <Input
                  id="media-import-title"
                  value={importTitle}
                  onChange={(e) => setImportTitle(e.target.value)}
                  placeholder="e.g., Standup Architecture Sync Clip"
                />
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <span className="text-xs font-semibold uppercase tracking-wider text-ink-muted">
                    CEFR Level
                  </span>
                  <div className="flex flex-wrap gap-1.5">
                    {CEFR_OPTIONS.map((lvl) => (
                      <button
                        key={lvl}
                        type="button"
                        aria-pressed={importCefr === lvl}
                        onClick={() => setImportCefr(lvl)}
                        className={cn(
                          "min-h-9 cursor-pointer rounded-full border px-3 py-1 font-mono text-xs font-medium",
                          importCefr === lvl
                            ? "border-primary bg-primary-soft text-primary"
                            : "border-border bg-surface-muted text-ink-muted",
                        )}
                      >
                        {lvl}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="space-y-1.5">
                  <span className="text-xs font-semibold uppercase tracking-wider text-ink-muted">
                    Accent
                  </span>
                  <div className="flex flex-wrap gap-1.5">
                    {ACCENT_OPTIONS.map((acc) => (
                      <button
                        key={acc}
                        type="button"
                        aria-pressed={importAccent === acc}
                        onClick={() => setImportAccent(acc)}
                        className={cn(
                          "min-h-9 cursor-pointer rounded-full border px-3 py-1 text-xs font-medium",
                          importAccent === acc
                            ? "border-primary bg-primary-soft text-primary"
                            : "border-border bg-surface-muted text-ink-muted",
                        )}
                      >
                        {acc}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="media-import-text"
                  className="text-xs font-semibold uppercase tracking-wider text-ink-muted"
                >
                  Transcript / Article Text (Optional)
                </label>
                <Textarea
                  id="media-import-text"
                  rows={4}
                  value={importTranscript}
                  onChange={(e) => setImportTranscript(e.target.value)}
                  placeholder="Paste any English transcript lines or article paragraphs to turn them into synced listening & shadowing segments…"
                />
              </div>
            </div>

            <DrawerFooter className="px-0">
              <Button
                type="submit"
                size="lg"
                disabled={importing}
                className="w-full justify-center"
              >
                {importing ? (
                  <>
                    <Loader2
                      className="size-4 animate-spin"
                      aria-hidden="true"
                    />
                    Importing &amp; Detecting Connected Speech…
                  </>
                ) : (
                  <>
                    <Sparkles className="size-4" aria-hidden="true" />
                    Add the lesson
                  </>
                )}
              </Button>
            </DrawerFooter>
          </form>
        </DrawerContent>
      </Drawer>
    </div>
  );
}
