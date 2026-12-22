import { describe, expect, it, vi } from "vitest";
import { addDemoUser } from "./fixtures/demo-user";

// The feed can't be fetched here; the importer then saves a sample episode, which is enough.
vi.mock("@/lib/security/safe-fetch", () => ({
  safeFetchText: vi.fn(async () => ({ ok: false, status: 503, text: "" })),
}));

import { ingestAndSaveMedia, listMediaLibrary } from "@/lib/media/store";
import { CURATED_PODCAST_FEEDS } from "@/lib/media/catalog";

describe("followed podcast feeds", () => {
  it("marks a curated feed as followed only for the learner who imported from it", async () => {
    const feed = CURATED_PODCAST_FEEDS[0];
    const learner = await addDemoUser("feed-follower");
    const other = await addDemoUser("feed-bystander");

    expect((await listMediaLibrary({ userId: learner })).subscribedFeedIds).not.toContain(feed.id);

    await ingestAndSaveMedia({ userId: learner, feedId: feed.id });

    expect((await listMediaLibrary({ userId: learner })).subscribedFeedIds).toEqual([feed.id]);
    expect((await listMediaLibrary({ userId: other })).subscribedFeedIds).toEqual([]);
  });
});
