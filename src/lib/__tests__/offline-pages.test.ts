import { readFileSync } from "node:fs";
import path from "node:path";
import { afterEach, expect, it, vi } from "vitest";
import {
  ACCOUNT_CACHE_NAME,
  ACCOUNT_KEY,
  PAGE_CACHE_PREFIX,
  clearOfflinePages,
  pageCacheName,
  saveVisitedPage,
} from "@/lib/offline/page-cache";
import { removePersistedQueryCache } from "@/lib/query/persister";

/** A small in-memory Cache Storage: enough for the marker and the page caches. */
function fakeCaches(initial: Record<string, Record<string, string>> = {}) {
  const store = new Map(
    Object.entries(initial).map(([name, entries]) => [name, new Map(Object.entries(entries))]),
  );
  const api = {
    store,
    keys: vi.fn(async () => [...store.keys()]),
    delete: vi.fn(async (name: string) => store.delete(name)),
    open: vi.fn(async (name: string) => {
      if (!store.has(name)) store.set(name, new Map());
      const entries = store.get(name)!;
      return {
        match: async (key: string) =>
          entries.has(key) ? new Response(entries.get(key)) : undefined,
        put: async (key: string, response: Response) => {
          entries.set(key, await response.text());
        },
      };
    }),
  };
  return api;
}

afterEach(() => {
  vi.unstubAllGlobals();
});

it("uses the same cache names as the service worker", () => {
  const sw = readFileSync(path.resolve(__dirname, "../../../public/sw.js"), "utf8");
  expect(sw).toContain(`const PAGE_CACHE_PREFIX = "${PAGE_CACHE_PREFIX}";`);
  expect(sw).toContain(`const ACCOUNT_CACHE_NAME = "${ACCOUNT_CACHE_NAME}";`);
  expect(sw).toContain(`const ACCOUNT_KEY = "${ACCOUNT_KEY}";`);
});

it("on sign-out deletes the marker and every account's pages", async () => {
  const caches = fakeCaches({
    [ACCOUNT_CACHE_NAME]: { [ACCOUNT_KEY]: "v1:ali" },
    [pageCacheName("v1:ali")]: { "https://x.test/": "<html>ali</html>" },
    [pageCacheName("v1:mona")]: { "https://x.test/": "<html>mona</html>" },
    "fluency-studio-static-v2": {},
  });
  vi.stubGlobal("caches", caches);

  await expect(clearOfflinePages()).resolves.toBe(true);
  expect([...caches.store.keys()]).toEqual(["fluency-studio-static-v2"]);
});

it("a late cleanup for an old account keeps the new account's pages", async () => {
  const caches = fakeCaches({
    [ACCOUNT_CACHE_NAME]: { [ACCOUNT_KEY]: "v1:mona" },
    [pageCacheName("v1:ali")]: { "https://x.test/": "<html>ali</html>" },
    [pageCacheName("v1:mona")]: { "https://x.test/": "<html>mona</html>" },
  });
  vi.stubGlobal("caches", caches);

  await expect(clearOfflinePages("v1:ali")).resolves.toBe(true);
  expect([...caches.store.keys()].sort()).toEqual(
    [ACCOUNT_CACHE_NAME, pageCacheName("v1:mona")].sort(),
  );
  expect(caches.store.get(ACCOUNT_CACHE_NAME)!.get(ACCOUNT_KEY)).toBe("v1:mona");
});

it("ending the marked account's session also removes its marker", async () => {
  const caches = fakeCaches({
    [ACCOUNT_CACHE_NAME]: { [ACCOUNT_KEY]: "v1:ali" },
    [pageCacheName("v1:ali")]: { "https://x.test/": "<html>ali</html>" },
  });
  vi.stubGlobal("caches", caches);

  await removePersistedQueryCache({ buster: "v1:ali" });
  expect([...caches.store.keys()]).toEqual([]);
});

it("reports a failed page cleanup even when the study data was removed", async () => {
  vi.stubGlobal("caches", {
    keys: vi.fn().mockRejectedValue(new Error("denied")),
    delete: vi.fn().mockRejectedValue(new Error("denied")),
    open: vi.fn().mockRejectedValue(new Error("denied")),
  });
  await expect(clearOfflinePages()).resolves.toBe(false);
  await expect(removePersistedQueryCache()).resolves.toBe(false);
});

/** The learner is on /vault, and the server answers with the given page. */
function visitVault(onFetch: () => void = () => {}) {
  const fetchPage = vi.fn(async () => {
    onFetch();
    return new Response("<html>vault</html>", { headers: { "Content-Type": "text/html" } });
  });
  vi.stubGlobal("window", { location: { href: "https://x.test/vault" } });
  vi.stubGlobal("fetch", fetchPage);
  return fetchPage;
}

it("saves a page reached through a link once", async () => {
  const caches = fakeCaches({ [ACCOUNT_CACHE_NAME]: { [ACCOUNT_KEY]: "v1:ali" } });
  vi.stubGlobal("caches", caches);
  const fetchPage = visitVault();

  await saveVisitedPage("v1:ali");
  await saveVisitedPage("v1:ali");
  expect(caches.store.get(pageCacheName("v1:ali"))!.get("https://x.test/vault")).toBe(
    "<html>vault</html>",
  );
  expect(fetchPage).toHaveBeenCalledTimes(1);
});

it.each<Record<string, Record<string, string>>>([{}, { [ACCOUNT_CACHE_NAME]: { [ACCOUNT_KEY]: "v1:mona" } }])(
  "saves nothing, and marks nobody, in a tab whose account is not the marked one",
  async (initial) => {
    const caches = fakeCaches(initial);
    vi.stubGlobal("caches", caches);
    const fetchPage = visitVault();

    await saveVisitedPage("v1:ali");
    expect(fetchPage).not.toHaveBeenCalled();
    expect(caches.store.has(pageCacheName("v1:ali"))).toBe(false);
    expect(caches.store.get(ACCOUNT_CACHE_NAME)?.get(ACCOUNT_KEY)).not.toBe("v1:ali");
  },
);

it("drops a page that arrives after the session ended", async () => {
  const caches = fakeCaches({ [ACCOUNT_CACHE_NAME]: { [ACCOUNT_KEY]: "v1:ali" } });
  vi.stubGlobal("caches", caches);
  visitVault(() => caches.store.clear());

  await saveVisitedPage("v1:ali");
  expect(caches.store.has(pageCacheName("v1:ali"))).toBe(false);
});
