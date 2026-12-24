const CACHE_NAME = "fluency-studio-static-v2";
// The learner's own pages, saved per account as they are opened so the app still opens
// offline. Only the account in the marker (set by the app shell, removed when the session
// ends) has its pages saved or served. Kept in step with src/lib/offline/page-cache.ts.
const PAGE_CACHE_PREFIX = "fluency-studio-pages-v2:";
const ANY_PAGE_CACHE_PREFIX = "fluency-studio-pages";
const ACCOUNT_CACHE_NAME = "fluency-studio-offline-account";
const ACCOUNT_KEY = "/__offline-account";
const STATIC_PREFIXES = ["/_next/static/", "/icons/"];
const STATIC_EXACT = ["/manifest.webmanifest", "/favicon.ico"];
// Pages that are never saved: signing in, and anything that is not an app page.
const UNCACHED_PAGE_PREFIXES = ["/login", "/signup", "/consent", "/api/"];
const SIGN_IN_PREFIXES = ["/login", "/signup"];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) => cache.addAll(["/icons/icon-192.svg", "/icons/icon-512.svg"]))
      .catch(() => undefined),
  );
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys
          .filter(
            (key) =>
              key !== CACHE_NAME &&
              key !== ACCOUNT_CACHE_NAME &&
              !key.startsWith(PAGE_CACHE_PREFIX),
          )
          .map((key) => caches.delete(key)),
      ),
    ),
  );
  self.clients.claim();
});

function isPublicStaticAsset(pathname) {
  return (
    STATIC_EXACT.includes(pathname) ||
    STATIC_PREFIXES.some((prefix) => pathname.startsWith(prefix))
  );
}

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  if (request.mode === "navigate") {
    if (SIGN_IN_PREFIXES.some((prefix) => url.pathname.startsWith(prefix))) {
      // Opening the sign-in page means no session to keep pages for, even when it was
      // opened directly and no app page was redirected there.
      event.waitUntil(clearSavedPages());
    } else if (!UNCACHED_PAGE_PREFIXES.some((prefix) => url.pathname.startsWith(prefix))) {
      event.respondWith(pageNetworkFirst(event, request, url));
    }
    return;
  }
  if (!isPublicStaticAsset(url.pathname)) return;

  event.respondWith(
    caches.match(request).then((cached) => {
      if (cached) return cached;
      return fetch(request).then((response) => {
        if (response.ok) {
          const clone = response.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(request, clone));
        }
        return response;
      });
    }),
  );
});

/** The cache key of a page: its path and query, without the fragment. */
function pageKey(url) {
  return url.origin + url.pathname + url.search;
}

/** The account whose pages may be saved and served, or null when nobody is marked. */
async function markedAccount() {
  try {
    const cache = await caches.open(ACCOUNT_CACHE_NAME);
    const marker = await cache.match(ACCOUNT_KEY);
    return marker ? await marker.text() : null;
  } catch {
    return null;
  }
}

function pageCacheName(account) {
  return PAGE_CACHE_PREFIX + encodeURIComponent(account);
}

/**
 * The account a page's own HTML names (see the app shell), URI-encoded. The marker alone can
 * lag behind the session cookie when another tab has just signed in as someone else.
 */
function pageOwner(html) {
  return /<meta name="offline-account" content="([^"]*)"/.exec(html)?.[1];
}

/**
 * Runs a change to the marker or the saved pages alone across tabs and this worker, so what
 * it has just checked still holds when it writes or deletes. Not reentrant. Browsers without Web Locks run it directly.
 */
async function withOfflineLock(change) {
  const locks = self.navigator?.locks;
  if (locks) await locks.request(ACCOUNT_CACHE_NAME, change);
  else await change();
}

/** Removes the account marker and every account's saved pages. */
async function clearSavedPages() {
  try {
    await withOfflineLock(async () => {
      await caches.delete(ACCOUNT_CACHE_NAME);
      const names = await caches.keys();
      await Promise.all(
        names
          .filter((name) => name.startsWith(ANY_PAGE_CACHE_PREFIX))
          .map((name) => caches.delete(name)),
      );
    });
  } catch {
    // Nothing more to do: unmarked pages are never served.
  }
}

/**
 * App pages come from the network whenever it answers, and each good answer replaces the
 * saved copy of the marked account. Offline, that account's saved copy is shown; a page it
 * never opened gets a short offline notice instead.
 */
async function pageNetworkFirst(event, request, url) {
  const account = await markedAccount();
  try {
    const response = await fetch(request);
    const landed = new URL(response.url || request.url);
    if (landed.pathname.startsWith("/login")) {
      // Sent to sign in: the saved pages belong to a session that has ended.
      await clearSavedPages();
    } else if (
      account &&
      response.ok &&
      response.type === "basic" &&
      !response.redirected &&
      (response.headers.get("content-type") || "").includes("text/html")
    ) {
      const copy = response.clone();
      // Keep the worker alive until the copy is saved; the page doesn't wait for it. A copy
      // is kept only if the session it was fetched for is still the marked one.
      event.waitUntil(
        (async () => {
          // Opened before the check, so it can't recreate a cache a sign-out just deleted.
          const cache = await caches.open(pageCacheName(account));
          const owner = pageOwner(await copy.clone().text());
          if (owner && owner !== encodeURIComponent(account)) {
            // Someone else is signed in now: this account's pages must not open offline.
            await withOfflineLock(async () => {
              if ((await markedAccount()) === account) await caches.delete(ACCOUNT_CACHE_NAME);
              await caches.delete(pageCacheName(account));
            });
          } else if (owner) {
            await withOfflineLock(async () => {
              if ((await markedAccount()) === account) await cache.put(pageKey(url), copy);
            });
          }
        })().catch(() => undefined),
      );
    }
    return response;
  } catch (error) {
    if (!account) throw error;
    const cache = await caches.open(pageCacheName(account)).catch(() => null);
    const saved = cache
      ? await cache.match(pageKey(url), { ignoreVary: true }).catch(() => undefined)
      : undefined;
    const hasPages = Boolean(cache) && (await cache.keys()).length > 0;
    // The session may have ended, or changed account, while the request was failing.
    if (!hasPages || (await markedAccount()) !== account) throw error;
    if (saved) return saved;
    return offlineNotice();
  }
}

function offlineNotice() {
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Offline · Fluency Studio</title>
<style>body{font-family:system-ui,sans-serif;max-width:28rem;margin:15vh auto;padding:0 1.5rem;line-height:1.5;color:#1f2937}
a{display:inline-block;margin-top:1rem;padding:.6rem 1rem;border-radius:.75rem;background:#4f46e5;color:#fff;text-decoration:none}</style>
</head><body><h1>You're offline</h1>
<p>This page hasn't been opened on this device yet, so there's no saved copy.
Your review cards are saved, and reviews you make offline sync when you're back online.</p>
<a href="/vault">Open Review</a></body></html>`;
  return new Response(html, {
    status: 503,
    headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" },
  });
}

// ---------------------------------------------------------------------------
// Daily review reminder (Web Push)
// ---------------------------------------------------------------------------

/**
 * Only pages of this app may be opened from a notification. The URL is resolved the way the
 * browser would (so "/\\evil.test" or "//evil.test" cannot escape) and kept only if same-origin.
 */
function safeAppPath(value) {
  if (typeof value !== "string" || !value.startsWith("/")) return "/";
  try {
    const url = new URL(value, self.location.origin);
    if (url.origin !== self.location.origin) return "/";
    return url.pathname + url.search + url.hash;
  } catch {
    return "/";
  }
}

self.addEventListener("push", (event) => {
  let payload = {};
  try {
    payload = event.data ? event.data.json() : {};
  } catch {
    payload = { body: event.data ? event.data.text() : "" };
  }
  const title = typeof payload.title === "string" && payload.title ? payload.title : "Time to review";
  event.waitUntil(
    self.registration.showNotification(title, {
      body: typeof payload.body === "string" ? payload.body : "",
      icon: "/icons/icon-192.png",
      badge: "/icons/badge-96.png",
      tag: typeof payload.tag === "string" ? payload.tag : "daily-review",
      data: { url: safeAppPath(payload.url) },
    }),
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const target = new URL(safeAppPath(event.notification.data?.url), self.location.origin).href;
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then(async (clients) => {
      const client = clients.find((c) => new URL(c.url).origin === self.location.origin);
      if (client) {
        await client.focus();
        if ("navigate" in client) {
          return client.navigate(target).catch(() => undefined);
        }
        return undefined;
      }
      return self.clients.openWindow(target);
    }),
  );
});

// The browser rotated the subscription: save the new one so reminders keep arriving.
self.addEventListener("pushsubscriptionchange", (event) => {
  event.waitUntil(
    (async () => {
      const settings = await fetch("/api/reminders", { credentials: "same-origin" }).then((r) =>
        r.ok ? r.json() : null,
      );
      if (!settings?.publicKey) return;
      const padding = "=".repeat((4 - (settings.publicKey.length % 4)) % 4);
      const raw = atob((settings.publicKey + padding).replace(/-/g, "+").replace(/_/g, "/"));
      const key = Uint8Array.from(raw, (c) => c.charCodeAt(0));
      const subscription = await self.registration.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: key,
      });
      // One request saves the new subscription and, only once that is stored, drops the old
      // one on the server. A failed save is retried; if it still fails, the progress page
      // shows this device as off so the learner can turn it on again.
      const body = JSON.stringify({
        subscription: subscription.toJSON(),
        replaces: event.oldSubscription?.endpoint,
      });
      for (const wait of [0, 2000, 8000]) {
        if (wait) await new Promise((resolve) => setTimeout(resolve, wait));
        const response = await fetch("/api/reminders", {
          method: "PUT",
          credentials: "same-origin",
          headers: { "Content-Type": "application/json" },
          body,
        }).catch(() => null);
        // 4xx (signed out, owned by another account) won't change on a retry.
        if (response && response.status < 500) return;
      }
    })().catch(() => undefined),
  );
});
