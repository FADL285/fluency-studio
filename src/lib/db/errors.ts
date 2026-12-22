/** Postgres `undefined_table` (42P01), on the error or on a wrapped cause. */
export function isMissingTableError(err: unknown): boolean {
  let current: unknown = err;
  for (let depth = 0; current && depth < 4; depth++) {
    if (typeof current === "object" && (current as { code?: unknown }).code === "42P01") {
      return true;
    }
    current = (current as { cause?: unknown }).cause;
  }
  return false;
}
