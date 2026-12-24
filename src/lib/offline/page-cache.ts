/**
 * The service worker (public/sw.js) saves each app page the learner opens, so the app
 * still opens offline. Those copies hold the learner's data, so they are kept per account
 * and only the signed-in account's copies are ever served.
 *
 * The account a page belongs to is a marker in Cache Storage, which this tab and the
 * service worker both read: the app shell sets it once the server has confirmed who is
 * signed in, and it is removed when the session ends. Pages are saved and served only
 * under the marked account, so a copy fetched for a session that has since ended is never
 * shown, even if it was written after the cleanup.
 *
 * Kept in step with the same names in public/sw.js.
 */
// v2: copies saved before pages named their account are dropped when the worker updates.
export const PAGE_CACHE_PREFIX = "fluency-studio-pages-v2:";
/** Matches every version, so sign-out also removes what a tab on an older version left. */
const ANY_PAGE_CACHE_PREFIX = "fluency-studio-pages";
export const ACCOUNT_CACHE_NAME = "fluency-studio-offline-account";
export const ACCOUNT_KEY = "/__offline-account";

/** The cache that holds one account's saved pages. */
export function pageCacheName(account: string): string {
  return PAGE_CACHE_PREFIX + encodeURIComponent(account);
}

/**
 * How a page's HTML says whose it is: `<meta name="offline-account">`, rendered by the app
 * shell. The marker can lag behind the session cookie (another tab may have just signed in
 * as someone else), so a page is saved only if its own HTML names the account. HTML that
 * names someone else means the account's session has ended.
 */
export const ACCOUNT_META_NAME = "offline-account";

export function accountMetaContent(account: string): string {
  return encodeURIComponent(account);
}

/** The account a page's HTML names, in the form of `accountMetaContent`. */
function pageOwner(html: string): string | undefined {
  return /<meta name="offline-account" content="([^"]*)"/.exec(html)?.[1];
}

/** The cache key of a page: its path and query, without the fragment. */
function pageKey(url: URL): string {
  return url.origin + url.pathname + url.search;
}

async function readAccount(): Promise<string | null> {
  const cache = await caches.open(ACCOUNT_CACHE_NAME);
  const marker = await cache.match(ACCOUNT_KEY);
  return marker ? marker.text() : null;
}

/**
 * Runs a change to the marker or the saved pages alone across tabs and the service worker, so
 * what it has just checked still holds when it writes or deletes. Not reentrant. Browsers without Web Locks run it directly.
 */
async function withOfflineLock(change: () => Promise<void>): Promise<void> {
  const locks = globalThis.navigator?.locks;
  if (locks) await locks.request(ACCOUNT_CACHE_NAME, change);
  else await change();
}

const GENERATION_HEADER = "X-Marker-Generation";

/** Identifies the current marker: every marking gets a new one, even for the same account. */
export async function markerGeneration(): Promise<string | null> {
  if (typeof caches === "undefined") return null;
  try {
    const marker = await (await caches.open(ACCOUNT_CACHE_NAME)).match(ACCOUNT_KEY);
    return marker ? marker.headers.get(GENERATION_HEADER) ?? "" : null;
  } catch {
    return null;
  }
}

/**
 * Marks `account` as the one whose pages may be saved and served. `seen` is the marker's
 * generation when the server was asked who is signed in. If the marker has changed since,
 * that answer may be older than the change: nothing is marked and this resolves "stale", so
 * the caller asks again.
 */
export async function setOfflineAccount(
  account: string,
  seen: string | null,
): Promise<"marked" | "stale" | "failed"> {
  if (typeof caches === "undefined" || typeof window === "undefined") return "failed";
  let stale = false;
  try {
    await withOfflineLock(async () => {
      if ((await readAccount()) === account) return;
      stale = (await markerGeneration()) !== seen;
      if (stale) return;
      const cache = await caches.open(ACCOUNT_CACHE_NAME);
      await cache.put(
        ACCOUNT_KEY,
        new Response(account, {
          headers: {
            "Content-Type": "text/plain",
            [GENERATION_HEADER]: `${Date.now()}-${Math.random()}`,
          },
        }),
      );
    });
  } catch {
    // Offline copies are a convenience: the app works without them.
    return "failed";
  }
  return stale ? "stale" : "marked";
}

/**
 * Saves a page the learner reached if it has no copy yet. The service worker only sees full
 * page loads: a tap on a link fetches the page's data without its HTML, so without this a
 * page reached only through links would not open offline. It never sets the marker, so a tab
 * left open after the session ended elsewhere saves nothing.
 */
export async function saveVisitedPage(account: string, href: string): Promise<void> {
  if (typeof caches === "undefined" || typeof window === "undefined") return;
  try {
    const url = new URL(href);
    if ((await readAccount()) !== account) return;
    const pages = await caches.open(pageCacheName(account));
    if (await pages.match(pageKey(url), { ignoreVary: true })) return;
    await savePage(account, url, pages);
  } catch {
    // Offline copies are a convenience: the app works without them.
  }
}

/** Saves still in flight in this tab, so overlapping visits to a page fetch it once. */
const pendingSaves = new Map<string, Promise<void>>();

function savePage(account: string, url: URL, pages: Cache): Promise<void> {
  const key = `${pageCacheName(account)} ${pageKey(url)}`;
  const pending = pendingSaves.get(key);
  if (pending) return pending;
  const save = fetchPage(account, url, pages).finally(() => pendingSaves.delete(key));
  pendingSaves.set(key, save);
  return save;
}

/**
 * Fetches a page's HTML and keeps it, if `account` is still the marked one by then. `pages`
 * is opened by the caller, before the fetch: opening it here could recreate a cache that
 * the end of the session has just deleted.
 */
async function fetchPage(account: string, url: URL, pages: Cache): Promise<void> {
  const generation = await markerGeneration();
  const response = await fetch(url.pathname + url.search, { credentials: "same-origin" });
  const sentToSignIn = response.redirected && new URL(response.url).pathname.startsWith("/login");
  if (response.status === 401 || sentToSignIn) {
    await clearOfflinePages(account, generation);
    return;
  }
  if (
    !response.ok ||
    response.redirected ||
    !(response.headers.get("content-type") ?? "").includes("text/html")
  ) {
    return;
  }
  const owner = pageOwner(await response.clone().text());
  if (owner && owner !== accountMetaContent(account)) {
    await clearOfflinePages(account, generation);
  } else if (owner) {
    await withOfflineLock(async () => {
      if ((await readAccount()) !== account) return;
      // A full page load may have saved a newer copy meanwhile.
      if (await pages.match(pageKey(url), { ignoreVary: true })) return;
      await pages.put(pageKey(url), response);
    });
  }
}

/**
 * Deletes saved pages. With `account`, only that account's pages (and its marker, if it is
 * still the marked one), so a tab that finds out late about an account change never
 * erases the new account's pages. With `generation` too, only if the marker is still that
 * one: the same account may have signed in again since. Without either, every account's pages.
 * Resolves false only if the browser refused.
 */
export async function clearOfflinePages(
  account?: string,
  generation?: string | null,
): Promise<boolean> {
  if (typeof caches === "undefined") return true;
  try {
    await withOfflineLock(async () => {
      if (account === undefined) {
        await caches.delete(ACCOUNT_CACHE_NAME);
        const names = await caches.keys();
        await Promise.all(
          names
            .filter((name) => name.startsWith(ANY_PAGE_CACHE_PREFIX))
            .map((name) => caches.delete(name)),
        );
        return;
      }
      if (generation !== undefined && (await markerGeneration()) !== generation) return;
      if ((await readAccount()) === account) await caches.delete(ACCOUNT_CACHE_NAME);
      await caches.delete(pageCacheName(account));
    });
    return true;
  } catch {
    return false;
  }
}
