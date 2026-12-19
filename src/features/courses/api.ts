/** Error from a course API call, keeping the HTTP status (0 for network errors). */
export class CourseRequestError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
    this.name = "CourseRequestError";
  }
}

export function isNotFound(error: unknown): boolean {
  return error instanceof CourseRequestError && error.status === 404;
}

/** Small fetch helper for the course screens: throws the API's error message. */
export async function courseRequest<T>(
  url: string,
  init?: { method?: "GET" | "POST" | "DELETE"; body?: unknown },
): Promise<T> {
  let response: Response;
  try {
    response = await fetch(url, {
      method: init?.method ?? "GET",
      headers: init?.body ? { "Content-Type": "application/json" } : undefined,
      body: init?.body ? JSON.stringify(init.body) : undefined,
    });
  } catch {
    throw new CourseRequestError("Couldn't reach the server. Check your connection.", 0);
  }
  const data = (await response.json().catch(() => null)) as
    | (T & { error?: string })
    | null;
  if (!response.ok) {
    throw new CourseRequestError(
      data?.error || "Something went wrong. Try again.",
      response.status,
    );
  }
  return data as T;
}

/** Tells cached screens (Today's next step, Review) that courses or lessons changed. */
export function announceCourseChange(): void {
  window.dispatchEvent(new CustomEvent("fluency:vocab-updated", { detail: { source: "courses" } }));
}

export function pluralize(count: number, word: string): string {
  return `${count} ${word}${count === 1 ? "" : "s"}`;
}

/** Posts a file as multipart form data; throws the API's error message like courseRequest. */
export async function courseUpload<T>(url: string, file: File): Promise<T> {
  const form = new FormData();
  form.append("file", file);
  let response: Response;
  try {
    response = await fetch(url, { method: "POST", body: form });
  } catch {
    throw new CourseRequestError("Couldn't reach the server. Check your connection.", 0);
  }
  const data = (await response.json().catch(() => null)) as (T & { error?: string }) | null;
  if (!response.ok) {
    throw new CourseRequestError(
      data?.error ||
        (response.status === 413 ? "That file is too big. Upload a smaller one." : "Something went wrong. Try again."),
      response.status,
    );
  }
  return data as T;
}
