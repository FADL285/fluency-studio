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
export const PAGE_CACHE_PREFIX = "fluency-studio-pages:";
export const ACCOUNT_CACHE_NAME = "fluency-studio-offline-account";
export const ACCOUNT_KEY = "/__offline-account";

/** The cache that holds one account's saved pages. */
export function pageCacheName(account: string): string {
  return PAGE_CACHE_PREFIX + encodeURIComponent(account);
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
 * Marks `account` as the one whose pages may be saved and served. When the account is new
 * on this device, the page the learner is on is saved too, because the service worker
 * didn't know whose it was when it loaded.
 */
export async function setOfflineAccount(account: string): Promise<void> {
  if (typeof caches === "undefined" || typeof window === "undefined") return;
  try {
    if ((await readAccount()) === account) return;
    const cache = await caches.open(ACCOUNT_CACHE_NAME);
    await cache.put(
      ACCOUNT_KEY,
      new Response(account, { headers: { "Content-Type": "text/plain" } }),
    );
    await savePage(account, new URL(window.location.href));
  } catch {
    // Offline copies are a convenience: the app works without them.
  }
}

/**
 * Saves the page the learner is on if it has no copy yet. The service worker only sees full
 * page loads: a tap on a link fetches the page's data without its HTML, so without this a
 * page reached only through links would not open offline. It never sets the marker, so a tab
 * left open after the session ended elsewhere saves nothing.
 */
export async function saveVisitedPage(account: string): Promise<void> {
  if (typeof caches === "undefined" || typeof window === "undefined") return;
  try {
    const url = new URL(window.location.href);
    if ((await readAccount()) !== account) return;
    const cache = await caches.open(pageCacheName(account));
    if (await cache.match(pageKey(url), { ignoreVary: true })) return;
    await savePage(account, url);
  } catch {
    // Offline copies are a convenience: the app works without them.
  }
}

/** Fetches a page's HTML and keeps it, if `account` is still the marked one by then. */
async function savePage(account: string, url: URL): Promise<void> {
  const response = await fetch(url.pathname + url.search, { credentials: "same-origin" });
  if (
    response.ok &&
    !response.redirected &&
    (response.headers.get("content-type") ?? "").includes("text/html") &&
    (await readAccount()) === account
  ) {
    await (await caches.open(pageCacheName(account))).put(pageKey(url), response);
  }
}

/**
 * Deletes saved pages. With `account`, only that account's pages (and its marker, if it is
 * still the marked one), so a tab that finds out late about an account change never
 * erases the new account's pages. Without it, every account's pages.
 * Resolves false only if the browser refused.
 */
export async function clearOfflinePages(account?: string): Promise<boolean> {
  if (typeof caches === "undefined") return true;
  try {
    if (account === undefined) {
      await caches.delete(ACCOUNT_CACHE_NAME);
      const names = await caches.keys();
      await Promise.all(
        names.filter((name) => name.startsWith(PAGE_CACHE_PREFIX)).map((name) => caches.delete(name)),
      );
      return true;
    }
    if ((await readAccount()) === account) await caches.delete(ACCOUNT_CACHE_NAME);
    await caches.delete(pageCacheName(account));
    return true;
  } catch {
    return false;
  }
}
