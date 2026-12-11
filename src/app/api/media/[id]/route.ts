import { NextResponse } from "next/server";
import { resolveRequestUser } from "@/lib/auth/session";
import { getMediaItemById } from "@/lib/media/store";

/**
 * GET /api/media/[id]
 * Returns a single playable media item with timestamped transcript segments and comprehension checks.
 */
export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const user = await resolveRequestUser(request);
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { id } = await params;
  const item = await getMediaItemById({ userId: user.id, id });
  if (!item) {
    return NextResponse.json({ error: "Media item not found." }, { status: 404 });
  }

  return NextResponse.json({ item }, { status: 200 });
}
