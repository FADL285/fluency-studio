"use client";

/** What this browser can do with notifications. */
export type PushSupport =
  | "supported"
  /** iPhone/iPad Safari: push only works after "Add to Home Screen". */
  | "needs-install"
  | "unsupported";

function isIos(): boolean {
  const ua = navigator.userAgent;
  return /iPad|iPhone|iPod/.test(ua) || (ua.includes("Macintosh") && navigator.maxTouchPoints > 1);
}

function isStandalone(): boolean {
  return (
    window.matchMedia?.("(display-mode: standalone)").matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true
  );
}

export function getPushSupport(): PushSupport {
  if (typeof window === "undefined") return "unsupported";
  const hasApis =
    "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
  if (isIos() && !isStandalone()) return "needs-install";
  return hasApis ? "supported" : "unsupported";
}

function base64UrlToBytes(value: string): Uint8Array<ArrayBuffer> {
  const padding = "=".repeat((4 - (value.length % 4)) % 4);
  const raw = atob((value + padding).replace(/-/g, "+").replace(/_/g, "/"));
  const bytes = new Uint8Array(new ArrayBuffer(raw.length));
  for (let i = 0; i < raw.length; i += 1) bytes[i] = raw.charCodeAt(i);
  return bytes;
}

async function registration(): Promise<ServiceWorkerRegistration> {
  const existing = await navigator.serviceWorker.getRegistration("/");
  if (existing) return existing;
  await navigator.serviceWorker.register("/sw.js", { scope: "/" });
  return navigator.serviceWorker.ready;
}

/** This browser's current subscription, if it has one. */
export async function currentSubscription(): Promise<PushSubscription | null> {
  if (getPushSupport() !== "supported") return null;
  const reg = await navigator.serviceWorker.getRegistration("/");
  return (await reg?.pushManager.getSubscription()) ?? null;
}

export class PushPermissionError extends Error {}

/** The browser's push service can hang (offline, blocked network); never leave the switch stuck. */
const SUBSCRIBE_TIMEOUT_MS = 20_000;

function withTimeout<T>(promise: Promise<T>, message: string): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error(message)), SUBSCRIBE_TIMEOUT_MS);
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

/**
 * Asks for permission (must run from a tap) and returns a subscription for the server's key.
 * Reuses the existing one when it was made for the same key.
 */
export async function subscribeThisDevice(publicKey: string): Promise<PushSubscriptionJSON> {
  const permission = await Notification.requestPermission();
  if (permission !== "granted") {
    throw new PushPermissionError(
      permission === "denied"
        ? "Notifications are blocked for this site. Allow them in your browser settings, then try again."
        : "Notifications were not allowed.",
    );
  }
  const reg = await registration();
  const key = base64UrlToBytes(publicKey);
  let subscription = await reg.pushManager.getSubscription();
  if (subscription) {
    const current = subscription.options.applicationServerKey;
    const same =
      current &&
      new Uint8Array(current).length === key.length &&
      new Uint8Array(current).every((byte, i) => byte === key[i]);
    if (!same) {
      await subscription.unsubscribe();
      subscription = null;
    }
  }
  subscription ??= await withTimeout(
    reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key }),
    "The browser's notification service didn't answer. Check your connection and try again.",
  );
  return subscription.toJSON();
}

/**
 * Stops push on this browser and returns the endpoint that should be forgotten on the server.
 * `unsubscribe()` resolving false means it was already inactive, which is just as good; a
 * rejection is a real failure and is thrown, so callers never report a live subscription gone.
 */
export async function unsubscribeThisDevice(): Promise<string | null> {
  const subscription = await currentSubscription();
  if (!subscription) return null;
  const endpoint = subscription.endpoint;
  await subscription.unsubscribe();
  return endpoint;
}

/**
 * Before signing out: this browser stops getting the learner's reminders, so a shared
 * device never shows the previous learner's due cards. The browser unsubscribe and the
 * server delete are tried independently, so either one alone still cuts the channel.
 * Returns whether both worked; sign-out never waits on it for long.
 */
export async function forgetThisDeviceOnSignOut(): Promise<boolean> {
  const work = (async () => {
    const subscription = await currentSubscription();
    if (!subscription) return true;
    const endpoint = subscription.endpoint;
    const [browser, server] = await Promise.allSettled([
      subscription.unsubscribe(),
      fetch("/api/reminders", {
        method: "DELETE",
        credentials: "same-origin",
        keepalive: true,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ endpoint }),
      }).then((response) => {
        if (!response.ok) throw new Error(`DELETE ${response.status}`);
      }),
    ]);
    return browser.status === "fulfilled" && server.status === "fulfilled";
  })().catch(() => false);
  const timedOut = new Promise<boolean>((resolve) => setTimeout(() => resolve(false), 3_000));
  return Promise.race([work, timedOut]);
}
