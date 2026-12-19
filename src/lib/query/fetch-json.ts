export class HttpError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
    this.name = "HttpError";
  }
}

/**
 * GETs JSON from the app's own API and throws an HttpError carrying the server's message.
 */
export async function fetchJson<T>(
  url: string,
  { signal, fallbackMessage }: { signal?: AbortSignal; fallbackMessage: string },
): Promise<T> {
  let response: Response;
  try {
    response = await fetch(url, { signal, cache: "no-store" });
  } catch (err) {
    if (err instanceof DOMException && err.name === "AbortError") throw err;
    throw new HttpError("Network error. Check your connection and try again.", 0);
  }
  const body = (await response.json().catch(() => null)) as unknown;
  if (!response.ok) {
    const serverMessage =
      body && typeof body === "object" && "error" in body && typeof body.error === "string"
        ? body.error
        : null;
    throw new HttpError(serverMessage || fallbackMessage, response.status);
  }
  return body as T;
}

export function errorMessage(error: unknown, fallback: string): string {
  return error instanceof Error && error.message ? error.message : fallback;
}
