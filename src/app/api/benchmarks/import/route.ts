import { NextResponse } from "next/server";
import { z } from "zod";
import { askAi, refusalFor, type AiAnswer } from "@/lib/ai/ask";
import { readBase64Upload, type AiAttachment } from "@/lib/ai/attachment";
import { resolveRequestUser } from "@/lib/auth/session";
import { isDemoMode } from "@/lib/db";
import { mapEfSetScore, roundIeltsBand, toStandardCefr } from "@/lib/ielts/scoring";
import { safeFetchText } from "@/lib/security/safe-fetch";
import { getWeaknessInsightsForUser, saveBenchmarkForUser } from "@/lib/ielts/store";
import type { BenchmarkTestDto } from "@/lib/ielts/types";
import type { CefrLevel } from "@/lib/types/domain";

export const runtime = "nodejs";

const importBenchmarkSchema = z
  .object({
    certificateUrl: z.string().trim().url().optional(),
    fileBase64: z.string().max(16_000_000).optional(),
    mimeType: z.string().trim().max(120).optional(),
    fileName: z.string().trim().max(200).optional(),
    manualNotes: z.string().trim().max(1000).optional(),
  })
  .refine((data) => Boolean(data.certificateUrl || data.fileBase64), {
    message:
      "Provide an EF SET / test certificate URL or upload a certificate screenshot/PDF.",
  });

const extractedCertificateSchema = z.object({
  source: z
    .enum(["external_efset", "ielts_official", "other"])
    .default("external_efset"),
  title: z.string().trim().min(1),
  testDate: z.string().trim().optional(),
  overallScore100: z.number().min(0).max(100).nullable(),
  cefrLevel: z.enum(["A1", "A2", "B1", "B2", "C1", "C2"]),
  ieltsEquiv: z.number().min(0).max(9),
  skillScores: z.record(z.string(), z.number()).default({}),
  extractionNoteAr: z.string().trim().min(1),
});

type ExtractedCertificate = z.infer<typeof extractedCertificateSchema>;

/** Reads a score written as text. Without one, returns null or, for the demo, a sample result. */
function parseCertificateFromTextHints(params: {
  text: string;
  certificateUrl?: string;
  fileName?: string;
  sampleWhenMissing: boolean;
}): ExtractedCertificate | null {
  const combined = `${params.certificateUrl ?? ""} ${params.fileName ?? ""} ${params.text}`;
  const lower = combined.toLowerCase();

  // Check for explicit 0-100 score like "68/100" or "Score: 68"
  const score100Match =
    /\b(\d{1,3})\s*(?:\/\s*100|out of 100)\b/i.exec(combined) ??
    /\bscore[:\s]+(\d{1,3})\b/i.exec(combined);

  // Check for IELTS band like "Band 3" or "IELTS 7.5". A low whole number needs the word
  // "band": in "IELTS 2 years ago" it is not a score.
  const ieltsBandMatch =
    /\bband[:\s]*(\d(?:\.[05])?)\b(?!\.\d)/i.exec(combined) ??
    /\bielts[:\s]*([4-9](?:\.[05])?|[0-3]\.[05])\b/i.exec(combined);

  // Check for CEFR string
  const cefrMatch = /\b(A1|A2|B1|B2|C1|C2)\b/i.exec(combined);

  const isIelts = /\bielts|idp|british council\b/i.test(lower);
  const isEfSet = /\befset|ef set\b/i.test(lower) || Boolean(params.certificateUrl?.includes("efset"));

  let score100 = score100Match ? Number(score100Match[1]) : null;
  if (score100 !== null && (score100 < 0 || score100 > 100)) {
    score100 = null;
  }

  let ieltsEquiv = ieltsBandMatch ? roundIeltsBand(Number(ieltsBandMatch[1])) : null;
  let cefrLevel: CefrLevel | null = cefrMatch
    ? (cefrMatch[1].toUpperCase() as CefrLevel)
    : null;

  if (score100 === null && ieltsEquiv !== null) {
    score100 = Math.min(95, Math.max(25, Math.round(ieltsEquiv * 8.8)));
  }

  if (score100 === null && cefrLevel !== null) {
    const cefrDefaultScore: Record<CefrLevel, number> = {
      A1: 26,
      A2: 36,
      B1: 46,
      B2: 56,
      C1: 66,
      C2: 80,
    };
    score100 = cefrDefaultScore[cefrLevel];
  }

  if (score100 === null) {
    if (!params.sampleWhenMissing) return null;
    const hash = combined
      .split("")
      .reduce((acc, ch) => (acc * 31 + ch.charCodeAt(0)) % 1000, 17);
    score100 = 61 + (hash % 9); // 61..69 (realistic C1 result)
  }

  const mapped = mapEfSetScore(score100);
  cefrLevel = cefrLevel ?? toStandardCefr(mapped.cefrLevel);
  ieltsEquiv = ieltsEquiv ?? mapped.ieltsBandEquiv;

  const source: ExtractedCertificate["source"] = isIelts
    ? "ielts_official"
    : isEfSet
      ? "external_efset"
      : "other";

  const title = isIelts
    ? "Imported IELTS Official / Mock Result"
    : isEfSet
      ? `EF SET Certificate (${cefrLevel})`
      : `External Result (${params.fileName || "Certificate"})`;

  return {
    source,
    title,
    testDate: new Date().toISOString(),
    overallScore100: mapped.score100,
    cefrLevel,
    ieltsEquiv,
    skillScores: {
      reading: Math.min(100, mapped.score100 + 3),
      listening: Math.min(100, mapped.score100 + 1),
      writing: Math.max(20, mapped.score100 - 4),
      speaking: Math.max(20, mapped.score100 - 2),
    },
    extractionNoteAr:
      "تم استخراج النتيجة وتحويلها لنظام Fluency Studio (CEFR + معادل IELTS) وإضافتها للرسم البياني الشهري.",
  };
}

function readCertificateWithAi(params: {
  userId: string;
  file?: AiAttachment | null;
  fetchedPageText?: string;
  certificateUrl?: string;
  manualNotes?: string;
}): Promise<AiAnswer<ExtractedCertificate>> {
  const prompt = [
    "Extract English proficiency test / certificate details from the provided file or webpage content.",
    params.certificateUrl ? `Certificate URL: ${params.certificateUrl}` : "",
    params.manualNotes ? `User notes: ${params.manualNotes}` : "",
    params.fetchedPageText
      ? `Fetched webpage excerpt:\n${params.fetchedPageText.slice(0, 4000)}`
      : "",
    "",
    "Return ONLY valid JSON matching the schema:",
    "- source: 'external_efset' | 'ielts_official' | 'other'",
    "- title: clear human-readable certificate/test title",
    "- testDate: ISO date string if visible, otherwise today's ISO date",
    "- overallScore100: 0-100 numeric score (convert IELTS band to approx 0-100 if needed, or null if unknown)",
    "- cefrLevel: A1 | A2 | B1 | B2 | C1 | C2",
    "- ieltsEquiv: 0-9 in 0.5 increments",
    "- skillScores: object mapping skill names (reading, listening, writing, speaking) to numeric scores",
    "- extractionNoteAr: concise confirmation note in natural Egyptian Arabic (العامية المصرية)",
  ]
    .filter(Boolean)
    .join("\n");

  return askAi({
    task: "certificate_extract",
    userId: params.userId,
    context: "ielts",
    prompt,
    attachment: params.file,
    shape: extractedCertificateSchema,
    temperature: 0.1,
    uncached: true,
  });
}

async function fetchUrlMetadataText(url: string): Promise<string> {
  try {
    const res = await safeFetchText(url, {
      timeoutMs: 3500,
      maxBytes: 1_000_000,
      headers: {
        Accept: "text/html,application/xhtml+xml,text/plain",
        "User-Agent": "FluencyStudio-BenchmarkImporter/1.0",
      },
    });
    if (!res.ok || !res.text) return "";
    return res.text
      .replace(/<script[\s\S]*?<\/script>/gi, " ")
      .replace(/<style[\s\S]*?<\/style>/gi, " ")
      .replace(/<[^>]+>/g, " ")
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, 5000);
  } catch {
    return "";
  }
}

/**
 * POST /api/benchmarks/import
 * Imports an external EF SET certificate URL or uploaded screenshot/PDF via Gemini Vision OCR
 * (with deterministic Demo Mode fallback) and persists the benchmark test.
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

  const parsed = importBenchmarkSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid import payload.", issues: parsed.error.issues },
      { status: 400 },
    );
  }

  const { certificateUrl, fileBase64, mimeType, fileName, manualNotes } =
    parsed.data;

  const normalizedFile = readBase64Upload(fileBase64, mimeType, "image/png");
  const fetchedPageText = certificateUrl
    ? await fetchUrlMetadataText(certificateUrl)
    : "";

  const answer: AiAnswer<ExtractedCertificate> | null =
    normalizedFile || fetchedPageText
      ? await readCertificateWithAi({
          userId: user.id,
          file: normalizedFile,
          fetchedPageText,
          certificateUrl,
          manualNotes,
        })
      : null;
  // Over the daily limit, wait for the AI rather than settle for what the text gives away.
  if (answer && !answer.ok && answer.reason === "daily_limit") {
    const { status, error } = refusalFor(answer);
    return NextResponse.json({ error }, { status });
  }

  const extracted = answer?.ok
    ? answer.data
    : parseCertificateFromTextHints({
        text: `${fetchedPageText} ${manualNotes ?? ""}`,
        certificateUrl,
        fileName,
        // Demo Mode never calls the AI, and still has to show what an import looks like.
        sampleWhenMissing: isDemoMode() && (!answer || answer.reason === "off"),
      });
  if (!extracted) {
    return NextResponse.json(
      {
        error:
          'Could not read a score from this certificate, so nothing was saved. Write it in the notes (for example "IELTS 7.5" or "68/100") and try again.',
      },
      { status: answer && !answer.ok ? 503 : 422 },
    );
  }

  const ocrUsed: "gemini_vision" | "url_parser" | "demo_fallback" =
    answer?.ok && normalizedFile
      ? "gemini_vision"
      : certificateUrl && !normalizedFile
        ? "url_parser"
        : "demo_fallback";

  const mappedFallback =
    extracted.overallScore100 !== null
      ? mapEfSetScore(extracted.overallScore100)
      : null;

  const source: BenchmarkTestDto["source"] = extracted.source;

  const { benchmark, dueInfo } = await saveBenchmarkForUser(user.id, {
    source,
    title: extracted.title,
    testDate: extracted.testDate,
    overallScore100: extracted.overallScore100,
    cefrLevel: extracted.cefrLevel,
    ieltsEquiv:
      roundIeltsBand(extracted.ieltsEquiv) ||
      mappedFallback?.ieltsBandEquiv ||
      6.5,
    skillScores: extracted.skillScores,
    certificateUrl: certificateUrl ?? null,
    notes:
      manualNotes?.trim() ||
      (ocrUsed === "gemini_vision"
        ? "Extracted automatically via Gemini Vision OCR."
        : ocrUsed === "url_parser"
          ? "Imported from external certificate URL."
          : "Imported from the score in the notes or file name."),
  });

  const { insights } = await getWeaknessInsightsForUser(user.id);

  return NextResponse.json(
    {
      benchmark,
      extractionNoteAr: extracted.extractionNoteAr,
      ocrUsed,
      dueInfo,
      weaknessInsights: insights.slice(0, 3),
    },
    { status: 201 },
  );
}
