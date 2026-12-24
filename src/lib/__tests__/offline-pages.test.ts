import { readFileSync } from "node:fs";
import path from "node:path";
import { afterEach, expect, it, vi } from "vitest";
import {
  ACCOUNT_CACHE_NAME,
  ACCOUNT_KEY,
  PAGE_CACHE_PREFIX,
  clearOfflinePages,
  markerGeneration,
  pageCacheName,
  saveVisitedPage,
  setOfflineAccount,
} from "@/lib/offline/page-cache";
import { removePersistedQueryCache } from "@/lib/query/persister";

/** A small in-memory Cache Storage: enough for the marker and the page caches. */
function fakeCaches(initial: Record<string, Record<string, string>> = {}) {
  const store = new Map(
    Object.entries(initial).map(([name, entries]) => [name, new Map(Object.entries(entries))]),
  );
  const headers = new Map<string, Headers>();
  const api = {
    store,
    keys: vi.fn(async () => [...store.keys()]),
    delete: vi.fn(async (name: string) => store.delete(name)),
    open: vi.fn(async (name: string) => {
      if (!store.has(name)) store.set(name, new Map());
      const entries = store.get(name)!;
      return {
        match: async (key: string) =>
          entries.has(key)
            ? new Response(entries.get(key), { headers: headers.get(`${name} ${key}`) })
            : undefined,
        put: async (key: string, response: Response) => {
          headers.set(`${name} ${key}`, response.headers);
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
    "fluency-studio-pages:v1%3Aali": { "https://x.test/": "<html>saved by an old tab</html>" },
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

const VAULT = "https://x.test/vault";

/** A page as the app shell renders it for `account`. */
function pageOf(account: string): string {
  return `<html><meta name="offline-account" content="${encodeURIComponent(account)}"/></html>`;
}

/** The server answers with the page of whoever the session cookie belongs to. */
function visitVault(onFetch: () => void = () => {}, signedIn = "v1:ali") {
  const fetchPage = vi.fn(async () => {
    onFetch();
    return new Response(pageOf(signedIn), { headers: { "Content-Type": "text/html" } });
  });
  vi.stubGlobal("window", {});
  vi.stubGlobal("fetch", fetchPage);
  return fetchPage;
}

it("saves a page reached through a link once", async () => {
  const caches = fakeCaches({ [ACCOUNT_CACHE_NAME]: { [ACCOUNT_KEY]: "v1:ali" } });
  vi.stubGlobal("caches", caches);
  const fetchPage = visitVault();

  await saveVisitedPage("v1:ali", VAULT);
  await saveVisitedPage("v1:ali", VAULT);
  expect(caches.store.get(pageCacheName("v1:ali"))!.get("https://x.test/vault")).toBe(
    pageOf("v1:ali"),
  );
  expect(fetchPage).toHaveBeenCalledTimes(1);
});

it.each<Record<string, Record<string, string>>>([{}, { [ACCOUNT_CACHE_NAME]: { [ACCOUNT_KEY]: "v1:mona" } }])(
  "saves nothing, and marks nobody, in a tab whose account is not the marked one",
  async (initial) => {
    const caches = fakeCaches(initial);
    vi.stubGlobal("caches", caches);
    const fetchPage = visitVault();

    await saveVisitedPage("v1:ali", VAULT);
    expect(fetchPage).not.toHaveBeenCalled();
    expect(caches.store.has(pageCacheName("v1:ali"))).toBe(false);
    expect(caches.store.get(ACCOUNT_CACHE_NAME)?.get(ACCOUNT_KEY)).not.toBe("v1:ali");
  },
);

it("drops a page that arrives after the session ended", async () => {
  const caches = fakeCaches({ [ACCOUNT_CACHE_NAME]: { [ACCOUNT_KEY]: "v1:ali" } });
  vi.stubGlobal("caches", caches);
  visitVault(() => caches.store.clear());

  await saveVisitedPage("v1:ali", VAULT);
  expect(caches.store.has(pageCacheName("v1:ali"))).toBe(false);
});

it("doesn't recreate the pages of a session that ends during the last account check", async () => {
  const caches = fakeCaches({ [ACCOUNT_CACHE_NAME]: { [ACCOUNT_KEY]: "v1:ali" } });
  vi.stubGlobal("caches", caches);
  let fetched = false;
  let cleanup: Promise<boolean> | undefined;
  visitVault(() => {
    fetched = true;
  });
  const open = caches.open.getMockImplementation()!;
  caches.open.mockImplementation(async (name) => {
    const cache = await open(name);
    if (!fetched || name !== ACCOUNT_CACHE_NAME) return cache;
    return {
      ...cache,
      match: async (key: string) => {
        const marker = await cache.match(key);
        // Not awaited here: it waits for the save, which holds the lock.
        cleanup ??= clearOfflinePages();
        return marker;
      },
    };
  });

  await saveVisitedPage("v1:ali", VAULT);
  expect(await cleanup).toBe(true);
  expect(caches.store.has(pageCacheName("v1:ali"))).toBe(false);
});

it("fetches a page once for overlapping visits, and again after a failure", async () => {
  const caches = fakeCaches({ [ACCOUNT_CACHE_NAME]: { [ACCOUNT_KEY]: "v1:ali" } });
  vi.stubGlobal("caches", caches);
  const fetchPage = visitVault();
  fetchPage.mockRejectedValueOnce(new Error("network"));

  await Promise.all([saveVisitedPage("v1:ali", VAULT), saveVisitedPage("v1:ali", VAULT)]);
  expect(fetchPage).toHaveBeenCalledTimes(1);

  await Promise.all([saveVisitedPage("v1:ali", VAULT), saveVisitedPage("v1:ali", VAULT)]);
  expect(fetchPage).toHaveBeenCalledTimes(2);
  expect(caches.store.get(pageCacheName("v1:ali"))!.has("https://x.test/vault")).toBe(true);
});

/** Ali is marked and has /media saved; the background fetch of /vault gets `response`. */
async function visitWith(response: Response) {
  const caches = fakeCaches({
    [ACCOUNT_CACHE_NAME]: { [ACCOUNT_KEY]: "v1:ali" },
    [pageCacheName("v1:ali")]: { "https://x.test/media": pageOf("v1:ali") },
  });
  vi.stubGlobal("caches", caches);
  vi.stubGlobal("window", {});
  vi.stubGlobal("fetch", vi.fn(async () => response));
  await saveVisitedPage("v1:ali", VAULT);
  return [...caches.store.keys()];
}

it("ends offline access when a page turns out to be another account's", async () => {
  const page = new Response(pageOf("v1:mona"), { headers: { "Content-Type": "text/html" } });
  expect(await visitWith(page)).toEqual([]);
});

it("ends offline access when a background save finds the session expired", async () => {
  expect(await visitWith(new Response("", { status: 401 }))).toEqual([]);

  const signIn = new Response("<html>sign in</html>", { headers: { "Content-Type": "text/html" } });
  Object.defineProperties(signIn, {
    redirected: { value: true },
    url: { value: "https://x.test/login?next=%2Fvault" },
  });
  expect(await visitWith(signIn)).toEqual([]);
});

it("keeps saved pages when the server only fails", async () => {
  expect(await visitWith(new Response("", { status: 500 }))).toHaveLength(2);
});

/** Web Locks for one lock name: each request waits for the one before it. */
function fakeLocks() {
  let last: Promise<unknown> = Promise.resolve();
  return {
    request: (_name: string, work: () => Promise<unknown>) => (last = last.then(work)),
  };
}

it("a late cleanup keeps the marker another account writes while it runs", async () => {
  const caches = fakeCaches({ [ACCOUNT_CACHE_NAME]: { [ACCOUNT_KEY]: "v1:ali" } });
  vi.stubGlobal("caches", caches);
  vi.stubGlobal("window", {});
  vi.stubGlobal("navigator", { locks: fakeLocks() });
  let marking: Promise<unknown> | undefined;
  const remove = caches.delete.getMockImplementation()!;
  caches.delete.mockImplementation(async (name) => {
    // Mona signs in after the cleanup has read Ali's marker, before it is deleted.
    marking ??= setOfflineAccount("v1:mona", null);
    await new Promise((resolve) => setTimeout(resolve, 5));
    return remove(name);
  });

  await clearOfflinePages("v1:ali");
  await marking;
  expect(caches.store.get(ACCOUNT_CACHE_NAME)?.get(ACCOUNT_KEY)).toBe("v1:mona");
});

it("keeps a newer copy the service worker saved during the background fetch", async () => {
  const caches = fakeCaches({ [ACCOUNT_CACHE_NAME]: { [ACCOUNT_KEY]: "v1:ali" } });
  vi.stubGlobal("caches", caches);
  visitVault(() => caches.store.get(pageCacheName("v1:ali"))!.set(VAULT, "newer copy"));

  await saveVisitedPage("v1:ali", VAULT);
  expect(caches.store.get(pageCacheName("v1:ali"))!.get(VAULT)).toBe("newer copy");
});

it("ignores an answer about who is signed in that is older than the marker", async () => {
  const caches = fakeCaches();
  vi.stubGlobal("caches", caches);
  vi.stubGlobal("window", {});
  const marked = () => caches.store.get(ACCOUNT_CACHE_NAME)?.get(ACCOUNT_KEY);

  const aliAsked = await markerGeneration();
  const monaAsked = await markerGeneration();
  expect(await setOfflineAccount("v1:mona", monaAsked)).toBe("marked");
  expect(await setOfflineAccount("v1:ali", aliAsked)).toBe("stale");
  expect(marked()).toBe("v1:mona");

  // Asked again after the change, the answer counts.
  expect(await setOfflineAccount("v1:ali", await markerGeneration())).toBe("marked");
  expect(marked()).toBe("v1:ali");
});

it("keeps the copies of an account that signed in again during a background fetch", async () => {
  const caches = fakeCaches();
  vi.stubGlobal("caches", caches);
  vi.stubGlobal("window", {});
  await setOfflineAccount("v1:ali", null);
  vi.stubGlobal("fetch", async () => {
    await clearOfflinePages();
    await setOfflineAccount("v1:ali", null);
    (await caches.open(pageCacheName("v1:ali"))).put("https://x.test/media", new Response("new"));
    return new Response("", { status: 401 });
  });

  await saveVisitedPage("v1:ali", VAULT);
  expect(caches.store.get(ACCOUNT_CACHE_NAME)?.get(ACCOUNT_KEY)).toBe("v1:ali");
  expect(caches.store.get(pageCacheName("v1:ali"))?.has("https://x.test/media")).toBe(true);
});

it("a late cleanup keeps an account that signed in again before it got the lock", async () => {
  const caches = fakeCaches();
  vi.stubGlobal("caches", caches);
  vi.stubGlobal("window", {});
  vi.stubGlobal("navigator", { locks: fakeLocks() });
  await setOfflineAccount("v1:ali", null);
  const earlier = await markerGeneration();

  const signOut = clearOfflinePages();
  const signIn = setOfflineAccount("v1:ali", null);
  await clearOfflinePages("v1:ali", earlier);
  await Promise.all([signOut, signIn]);
  expect(caches.store.get(ACCOUNT_CACHE_NAME)?.get(ACCOUNT_KEY)).toBe("v1:ali");
});

it("reports a marker the browser refused to write", async () => {
  vi.stubGlobal("window", {});
  vi.stubGlobal("caches", { open: vi.fn().mockRejectedValue(new Error("denied")) });
  expect(await setOfflineAccount("v1:ali", null)).toBe("failed");
});

it("sign-out keeps pages saved for the account that signs in right after it", async () => {
  const caches = fakeCaches({ [ACCOUNT_CACHE_NAME]: { [ACCOUNT_KEY]: "v1:ali" } });
  vi.stubGlobal("caches", caches);
  vi.stubGlobal("window", {});
  vi.stubGlobal("navigator", { locks: fakeLocks() });
  let signIn: Promise<unknown> | undefined;
  const keys = caches.keys.getMockImplementation()!;
  caches.keys.mockImplementation(async () => {
    // Mona signs in once the marker is gone, while the sweep is listing caches.
    signIn ??= setOfflineAccount("v1:mona", null).then(() => caches.open(pageCacheName("v1:mona")));
    await new Promise((resolve) => setTimeout(resolve, 5));
    return keys();
  });

  await clearOfflinePages();
  await signIn;
  expect(caches.store.has(pageCacheName("v1:mona"))).toBe(true);
});
