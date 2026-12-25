import { NextResponse } from "next/server";
import { z } from "zod";
import { resolveRequestUser } from "@/lib/auth/session";
import { listCurriculumUnitsForUser } from "@/lib/curriculum/store";
import type { LearningTrackId } from "@/lib/curriculum/types";
import type { CefrLevel } from "@/lib/types/domain";

const trackSchema = z.enum(["general", "business_tech", "slang", "expressions"]);
const cefrSchema = z.enum(["A1", "A2", "B1", "B2", "C1", "C2"]);

/**
 * GET /api/curriculum?track=general|business_tech|slang|expressions&cefrLevel=A1..C2
 */
export async function GET(request: Request) {
  const user = await resolveRequestUser(request);
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { searchParams } = new URL(request.url);
  const rawTrack = searchParams.get("track")?.trim() ?? "";
  const rawCefr = (
    searchParams.get("cefrLevel") ??
    searchParams.get("cefr") ??
    ""
  )
    .trim()
    .toUpperCase();

  let track: LearningTrackId | undefined;
  if (rawTrack && rawTrack.toLowerCase() !== "all") {
    const parsedTrack = trackSchema.safeParse(rawTrack);
    if (!parsedTrack.success) {
      return NextResponse.json(
        { error: "Invalid curriculum track filter." },
        { status: 400 },
      );
    }
    track = parsedTrack.data;
  }

  let cefrLevel: CefrLevel | undefined;
  if (rawCefr && rawCefr !== "ALL") {
    const parsedCefr = cefrSchema.safeParse(rawCefr);
    if (!parsedCefr.success) {
      return NextResponse.json(
        { error: "Invalid CEFR level filter." },
        { status: 400 },
      );
    }
    cefrLevel = parsedCefr.data;
  }

  const data = await listCurriculumUnitsForUser({
    userId: user.id,
    track,
    cefrLevel,
  });

  return NextResponse.json(data, { status: 200 });
}
