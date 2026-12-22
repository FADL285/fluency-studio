import { NextResponse } from "next/server";
import { z } from "zod";
import { AiUnavailableError, extractSessionContent } from "@/lib/ai/client";
import { AiQuotaExceededError } from "@/lib/ai/quota";
import { resolveRequestUser } from "@/lib/auth/session";
import { BodyTooLargeError, readLimitedBody, readLimitedJson } from "@/lib/http/limited-body";
import { MAX_SLIDE_TEXT_CHARS, isImportFileType } from "@/lib/courses/extract";
import { courseErrorResponse } from "@/lib/courses/http";
import {
  type ImportSource,
  SlideImportError,
  annotatePreview,
  fetchImportSource,
} from "@/lib/courses/import";

export const runtime = "nodejs";
export const maxDuration = 60;

/** Uploads stay under the hosting platform's request body limit (4.5 MB). */
const MAX_UPLOAD_BYTES = 4 * 1024 * 1024;
/** The file plus room for the multipart boundaries and headers. */
const MAX_MULTIPART_BYTES = MAX_UPLOAD_BYTES + 64 * 1024;
/** 200k characters of pasted text, even if every one is sent as a \uXXXX escape (6 bytes). */
const MAX_JSON_BYTES = 1536 * 1024;

const previewSchema = z.union([
  z.object({ url: z.string().trim().min(1).max(2000) }),
  z.object({ text: z.string().trim().min(40).max(200_000) }),
]);

async function readSource(request: Request): Promise<ImportSource> {
  const contentType = request.headers.get("content-type") ?? "";

  if (contentType.includes("multipart/form-data")) {
    const body = await readLimitedBody(request, MAX_MULTIPART_BYTES);
    const form = await new Response(body, { headers: { "content-type": contentType } })
      .formData()
      .catch(() => null);
    const file = form?.get("file");
    if (!(file instanceof File) || file.size === 0) {
      throw new SlideImportError("Choose a PDF or an image to upload.");
    }
    if (!isImportFileType(file.type)) {
      throw new SlideImportError("Upload a PDF or an image (PNG, JPG, WebP).", 415);
    }
    if (file.size > MAX_UPLOAD_BYTES) {
      throw new SlideImportError(
        "That file is bigger than 4 MB. Upload part of it, or share it as a link.",
        413,
      );
    }
    const base64 = Buffer.from(await file.arrayBuffer()).toString("base64");
    return { kind: "file", mimeType: file.type, base64 };
  }

  const parsed = previewSchema.safeParse(await readLimitedJson(request, MAX_JSON_BYTES));
  if (!parsed.success) {
    throw new SlideImportError("Paste a link or the lesson text, or upload a file.");
  }
  return "url" in parsed.data
    ? fetchImportSource(parsed.data.url)
    : { kind: "text", text: parsed.data.text.slice(0, MAX_SLIDE_TEXT_CHARS) };
}

/**
 * POST /api/import/preview
 * Body: JSON { url } (any public page or PDF link) or { text }, or multipart
 * form data with `file` (PDF or image). Returns what the AI found, each item
 * marked new / saved / known against the learner's own items. Nothing is saved.
 */
export async function POST(request: Request) {
  const user = await resolveRequestUser(request);
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  try {
    const source = await readSource(request);
    const preview = await extractSessionContent(
      source.kind === "file"
        ? { file: { mimeType: source.mimeType, base64: source.base64 } }
        : { slideText: source.text },
      user.id,
    );
    if (!preview.isLessonMaterial) {
      return NextResponse.json(
        { error: "This doesn't look like an English lesson. Try your class slides or a page that explains English." },
        { status: 422 },
      );
    }
    if (preview.words.length === 0 && preview.grammar.length === 0) {
      return NextResponse.json(
        { error: "Didn't find vocabulary or grammar to learn in this material." },
        { status: 422 },
      );
    }
    return NextResponse.json({ preview: await annotatePreview(user.id, preview) });
  } catch (error) {
    if (error instanceof BodyTooLargeError) {
      return NextResponse.json(
        { error: "That file is bigger than 4 MB. Upload part of it, or share it as a link." },
        { status: 413 },
      );
    }
    if (error instanceof SlideImportError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    if (error instanceof AiQuotaExceededError) {
      return NextResponse.json(
        { error: `You've used today's ${error.limit} AI requests. Try again after midnight Cairo time.` },
        { status: 429 },
      );
    }
    if (error instanceof AiUnavailableError) {
      return NextResponse.json(
        { error: "Import needs the AI to be set up. Add the lesson and paste words by hand for now." },
        { status: 503 },
      );
    }
    return courseErrorResponse(error);
  }
}
