import { readFileSync } from "node:fs";
import path from "node:path";
import { afterEach, expect, it, vi } from "vitest";
import { PAGE_CACHE_NAME, clearOfflinePages } from "@/lib/offline/page-cache";
import { removePersistedQueryCache } from "@/lib/query/persister";

afterEach(() => {
  vi.unstubAllGlobals();
});

it("uses the same page cache name as the service worker", () => {
  const sw = readFileSync(path.resolve(__dirname, "../../../public/sw.js"), "utf8");
  expect(sw).toContain(`const PAGE_CACHE_NAME = "${PAGE_CACHE_NAME}";`);
});

it("deletes the saved pages, and reports a refusal", async () => {
  const remove = vi.fn().mockResolvedValue(true);
  vi.stubGlobal("caches", { delete: remove });
  await expect(clearOfflinePages()).resolves.toBe(true);
  expect(remove).toHaveBeenCalledWith(PAGE_CACHE_NAME);

  vi.stubGlobal("caches", { delete: vi.fn().mockRejectedValue(new Error("denied")) });
  await expect(clearOfflinePages()).resolves.toBe(false);
});

it("clears the saved pages whenever the study data is wiped", async () => {
  const remove = vi.fn().mockResolvedValue(true);
  vi.stubGlobal("caches", { delete: remove });

  await removePersistedQueryCache();
  await removePersistedQueryCache({ buster: "user-1" });

  expect(remove).toHaveBeenCalledTimes(2);
  expect(remove).toHaveBeenCalledWith(PAGE_CACHE_NAME);
});
