const CACHE_NAME = "fluency-studio-static-v2";
// The learner's own pages, saved as they are opened so the app still opens offline.
// Kept in step with PAGE_CACHE_NAME in src/lib/offline/page-cache.ts, which clears it on
// sign-out.
const PAGE_CACHE_NAME = "fluency-studio-pages-v1";
const STATIC_PREFIXES = ["/_next/static/", "/icons/"];
const STATIC_EXACT = ["/manifest.webmanifest", "/favicon.ico"];
// Pages that are never saved: signing in, and anything that is not an app page.
const UNCACHED_PAGE_PREFIXES = ["/login", "/signup", "/consent", "/api/"];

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
          .filter((key) => key !== CACHE_NAME && key !== PAGE_CACHE_NAME)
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
    if (!UNCACHED_PAGE_PREFIXES.some((prefix) => url.pathname.startsWith(prefix))) {
      event.respondWith(pageNetworkFirst(request, url));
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

/**
 * App pages come from the network whenever it answers, and each good answer replaces the
 * saved copy. Offline, the saved copy of that page is shown; a page never opened before
 * gets a short offline notice instead.
 */
async function pageNetworkFirst(request, url) {
  try {
    const response = await fetch(request);
    const landed = new URL(response.url || request.url);
    if (landed.pathname.startsWith("/login")) {
      // Sent to sign in: the saved pages belong to a session that has ended.
      await caches.delete(PAGE_CACHE_NAME);
    } else if (
      response.ok &&
      response.type === "basic" &&
      !response.redirected &&
      (response.headers.get("content-type") || "").includes("text/html")
    ) {
      const copy = response.clone();
      caches
        .open(PAGE_CACHE_NAME)
        .then((cache) => cache.put(pageKey(url), copy))
        .catch(() => undefined);
    }
    return response;
  } catch (error) {
    const saved = await caches
      .open(PAGE_CACHE_NAME)
      .then((cache) => cache.match(pageKey(url), { ignoreVary: true }))
      .catch(() => undefined);
    if (saved) return saved;
    if (url.pathname === "/" || !(await hasSavedPages())) throw error;
    return offlineNotice();
  }
}

async function hasSavedPages() {
  const cache = await caches.open(PAGE_CACHE_NAME).catch(() => null);
  return Boolean(cache && (await cache.keys()).length);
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
