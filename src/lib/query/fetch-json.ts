export class HttpError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
    this.name = "HttpError";
  }
}

const REQUEST_TIMEOUT_MS = 15_000;

/**
 * GETs JSON from the app's own API and throws an HttpError carrying the server's message.
 * A 15s deadline covers the response body too, so a stalled request fails and can retry.
 */
export async function fetchJson<T>(
  url: string,
  { signal, fallbackMessage }: { signal?: AbortSignal; fallbackMessage: string },
): Promise<T> {
  const deadline = AbortSignal.timeout(REQUEST_TIMEOUT_MS);
  const combined = signal ? AbortSignal.any([signal, deadline]) : deadline;
  try {
    const response = await fetch(url, { signal: combined, cache: "no-store" });
    if (!response.ok) {
      // A non-JSON error body falls back to the default message. A timeout or abort while
      // reading still rejects, except that a 401 stays a 401 so the app signs out cleanly.
      const body = (await response.json().catch((err: unknown) => {
        if (err instanceof SyntaxError) return null;
        if (response.status === 401 && !signal?.aborted) return null;
        throw err;
      })) as unknown;
      const serverMessage =
        body && typeof body === "object" && "error" in body && typeof body.error === "string"
          ? body.error
          : null;
      throw new HttpError(serverMessage || fallbackMessage, response.status);
    }
    // A broken body on a 2xx must fail the query, so cached data is kept, not replaced.
    return (await response.json()) as T;
  } catch (err) {
    if (err instanceof HttpError) throw err;
    // The caller left (unmount or newer request): pass the abort through untouched.
    if (signal?.aborted) throw err;
    if (deadline.aborted) throw new HttpError("The server took too long to answer.", 0);
    if (err instanceof SyntaxError) throw new HttpError(fallbackMessage, 0);
    throw new HttpError("Network error. Check your connection and try again.", 0);
  }
}

export function errorMessage(error: unknown, fallback: string): string {
  return error instanceof Error && error.message ? error.message : fallback;
}
