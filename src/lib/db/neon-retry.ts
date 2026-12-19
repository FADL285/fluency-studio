/**
 * Neon's HTTP endpoint answers 5xx with `"neon:retryable": true` while a suspended compute
 * is waking up ("The endpoint is taking longer than expected to become active"). The query
 * never reached Postgres in that case, so it is safe to send it again, writes included.
 */
export const NEON_RETRY_DELAYS_MS = [400, 1200, 2500] as const;

type FetchLike = (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>;

/** True when Neon marked this response as safe to retry. */
export async function isRetryableNeonResponse(response: Response): Promise<boolean> {
  if (response.status < 500) return false;
  try {
    const body: unknown = await response.clone().json();
    return (
      typeof body === "object" &&
      body !== null &&
      (body as Record<string, unknown>)["neon:retryable"] === true
    );
  } catch {
    return false;
  }
}

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/** Wraps fetch so Neon cold-start responses are retried with a short backoff. */
export function createNeonRetryFetch(
  baseFetch: FetchLike = (input, init) => fetch(input, init),
  delays: readonly number[] = NEON_RETRY_DELAYS_MS,
  wait: (ms: number) => Promise<void> = sleep,
): FetchLike {
  return async (input, init) => {
    let response = await baseFetch(input, init);
    for (const delay of delays) {
      if (!(await isRetryableNeonResponse(response))) return response;
      await wait(delay);
      response = await baseFetch(input, init);
    }
    return response;
  };
}
