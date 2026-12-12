import { NextResponse } from "next/server";
import { z } from "zod";
import { cefrLevelSchema } from "@/features/capture/schemas";
import { resolveRequestUser } from "@/lib/auth/session";
import {
  ingestAndSaveMedia,
  listMediaLibrary,
  MediaImportError,
} from "@/lib/media/store";

const mediaPostSchema = z
  .object({
    url: z.string().trim().url().optional(),
    sourceType: z.enum(["youtube", "podcast", "article"]).optional(),
    title: z.string().trim().min(1).max(200).optional(),
    transcriptText: z.string().trim().min(10).max(20000).optional(),
    feedId: z.string().trim().min(1).optional(),
    channelId: z.string().trim().min(1).optional(),
    accent: z.enum(["US", "UK", "Global"]).optional(),
    cefrLevel: cefrLevelSchema.optional(),
  })
  .refine(
    (data) =>
      Boolean(data.url || data.transcriptText || data.feedId || data.channelId),
    {
      message:
        "Provide a YouTube/Podcast/Article URL, a curated feed/channel ID, or transcript text.",
    },
  );

/**
 * GET /api/media?type=youtube|podcast|article&q=...
 * Returns media items along with curated podcast RSS feeds and YouTube channels.
 */
export async function GET(request: Request) {
  const user = await resolveRequestUser(request);
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { searchParams } = new URL(request.url);
  const type = searchParams.get("type") ?? undefined;
  const q = searchParams.get("q") ?? undefined;

  const catalog = await listMediaLibrary({
    userId: user.id,
    type,
    q,
  });

  return NextResponse.json(catalog, { status: 200 });
}

/**
 * POST /api/media
 * Imports a YouTube URL, Podcast RSS feed, Web Article, or raw transcript into the media library.
 */
export async function POST(request: Request) {
  const user = await resolveRequestUser(request);
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload." }, { status: 400 });
  }

  const parsed = mediaPostSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid media import payload.", issues: parsed.error.issues },
      { status: 400 },
    );
  }

  try {
    const item = await ingestAndSaveMedia({
      userId: user.id,
      ...parsed.data,
    });

    return NextResponse.json({ item }, { status: 201 });
  } catch (error) {
    if (error instanceof MediaImportError) {
      return NextResponse.json(
        {
          error: error.message,
          code: error.code,
          reasonAr: error.reasonAr,
        },
        { status: error.status },
      );
    }
    throw error;
  }
}
