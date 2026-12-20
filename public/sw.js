const CACHE_NAME = "fluency-studio-static-v2";
const STATIC_PREFIXES = ["/_next/static/", "/icons/"];
const STATIC_EXACT = ["/manifest.webmanifest", "/favicon.ico"];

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
          .filter((key) => key !== CACHE_NAME)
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
