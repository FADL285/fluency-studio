import { NextResponse } from "next/server";
import { isCronRequest } from "@/lib/auth/cron";
import { fillPendingExplanations } from "@/lib/capture/pending-explanations";

export const runtime = "nodejs";
export const maxDuration = 120;
/** The last word must start early enough to finish: two 20s model attempts and the write. */
const START_WINDOW_MS = 60_000;

/**
 * GET /api/cron/pending-words
 * Called once an hour. Explains words that were saved while the AI did not answer.
 */
export async function GET(request: Request) {
  const deadline = Date.now() + START_WINDOW_MS;
  if (!isCronRequest(request)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const result = await fillPendingExplanations(deadline);
  console.info("[pending-words] finished", JSON.stringify(result));
  return NextResponse.json(result);
}
