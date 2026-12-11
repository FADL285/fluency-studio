import { NextResponse } from "next/server";
import { captureAndSchedule } from "@/features/capture/capture-service";
import { captureRequestSchema } from "@/features/capture/schemas";
import {
  DEMO_USER,
  extractApiKeyToken,
  getCurrentUser,
  verifyApiKeyHeader,
} from "@/lib/auth/session";
import { isDatabaseConfigured } from "@/lib/db";

/**
 * POST /api/capture
 * Captures raw English text or a URL from Quick Capture, PWA Share Target, or API clients.
 */
export async function POST(request: Request) {
  const token = extractApiKeyToken(request);
  let user = null;

  if (token) {
    const keyResult = await verifyApiKeyHeader(request);
    if (!keyResult.valid || !keyResult.userId) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    user = isDatabaseConfigured()
      ? {
          id: keyResult.userId,
          name: keyResult.keyName ?? "API Client",
          email: "",
          isDemoMode: false,
        }
      : DEMO_USER;
  } else {
    user = await getCurrentUser();
  }

  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload." }, { status: 400 });
  }

  const parsed = captureRequestSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid capture payload.", issues: parsed.error.issues },
      { status: 400 },
    );
  }

  const data = parsed.data;
  const response = await captureAndSchedule({
    userId: user.id,
    text: data.text,
    url: data.url,
    contextSentence: data.contextSentence,
    sourceType: data.sourceType,
    timestampSec: data.timestampSec,
    tags: data.tags,
  });

  return NextResponse.json(response, {
    status: response.status === "created" ? 201 : 200,
  });
}
