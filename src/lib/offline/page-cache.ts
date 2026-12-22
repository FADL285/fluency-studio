/**
 * The service worker (public/sw.js) saves each app page the learner opens, so the app
 * still opens offline. Those copies hold the learner's data, so they are removed with the
 * rest of this device's study data when the session ends.
 */
export const PAGE_CACHE_NAME = "fluency-studio-pages-v1";

/** Deletes the saved pages. Resolves false only if the browser refused. */
export async function clearOfflinePages(): Promise<boolean> {
  if (typeof caches === "undefined") return true;
  try {
    await caches.delete(PAGE_CACHE_NAME);
    return true;
  } catch {
    return false;
  }
}
