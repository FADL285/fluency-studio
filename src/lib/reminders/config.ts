import "server-only";
/** Server-side Web Push settings. Both VAPID keys are needed; the public one is also sent to the browser. */
export interface PushConfig {
  publicKey: string;
  privateKey: string;
  subject: string;
}

/**
 * Reads VAPID keys from the environment. Returns null when push is not set up, so the app
 * still runs (the reminder card then explains that notifications are not available).
 */
export function getPushConfig(): PushConfig | null {
  const publicKey = process.env.VAPID_PUBLIC_KEY?.trim();
  const privateKey = process.env.VAPID_PRIVATE_KEY?.trim();
  if (!publicKey || !privateKey) return null;
  return { publicKey, privateKey, subject: vapidSubject() };
}

/** VAPID needs a contact: an explicit subject, else the app's own https origin. */
function vapidSubject(): string {
  const explicit = process.env.VAPID_SUBJECT?.trim();
  if (explicit) return explicit;
  const appUrl = process.env.BETTER_AUTH_URL?.trim();
  if (appUrl?.startsWith("https://")) return new URL(appUrl).origin;
  return "https://fluency-studio.fadl.info";
}

/**
 * Push services the browser may hand us. Anything else is refused, so a crafted
 * "subscription" can never make the server send requests to an arbitrary host.
 */
const PUSH_SERVICE_HOST_SUFFIXES = [
  "fcm.googleapis.com",
  "android.googleapis.com",
  "push.services.mozilla.com",
  "push.apple.com",
  "notify.windows.com",
];

export function isAllowedPushEndpoint(endpoint: string): boolean {
  let url: URL;
  try {
    url = new URL(endpoint);
  } catch {
    return false;
  }
  if (url.protocol !== "https:" || url.port !== "") return false;
  const host = url.hostname.toLowerCase();
  return PUSH_SERVICE_HOST_SUFFIXES.some(
    (suffix) => host === suffix || host.endsWith(`.${suffix}`),
  );
}
