import type { Metadata } from "next";
import { MediaHub } from "@/features/media/media-hub";
import { DEMO_USER, getCurrentUser } from "@/lib/auth/session";
import { listMediaLibrary } from "@/lib/media/store";

export const metadata: Metadata = { title: "Media" };

export const dynamic = "force-dynamic";

export default async function MediaPage({
  searchParams,
}: {
  searchParams: Promise<{ mode?: string | string[] }>;
}) {
  const { mode } = await searchParams;
  const user = await getCurrentUser();
  const catalog = await listMediaLibrary({
    userId: user?.id ?? DEMO_USER.id,
  });

  return (
    <MediaHub
      initialItems={catalog.items}
      podcastFeeds={catalog.podcastFeeds}
      youtubeChannels={catalog.youtubeChannels}
      initialSubscribedFeedIds={catalog.subscribedFeedIds}
      shadowing={mode === "shadowing"}
    />
  );
}
