import { NextResponse } from "next/server";
import { loadUserVaultSnapshot } from "@/features/capture/capture-service";
import { resolveRequestUser } from "@/lib/auth/session";
import {
  exportVaultToJson,
  exportVocabToAnkiTsv,
  exportVocabToCsv,
} from "@/lib/export/serializers";

/**
 * GET /api/export?format=json|csv|anki
 * Downloads the user's Fluency Studio vault as a JSON backup, RFC-4180 CSV, or Anki TSV deck.
 */
export async function GET(request: Request) {
  const user = await resolveRequestUser(request);
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { searchParams } = new URL(request.url);
  const format = (searchParams.get("format") ?? "json").trim().toLowerCase();
  const dateStamp = new Date().toISOString().slice(0, 10);

  const { vocab, grammar } = await loadUserVaultSnapshot(user.id);

  if (format === "json") {
    const payload = exportVaultToJson({ vocab, grammar });
    return new Response(payload, {
      status: 200,
      headers: {
        "Content-Type": "application/json; charset=utf-8",
        "Content-Disposition": `attachment; filename="fluency-studio-vault-${dateStamp}.json"`,
        "Cache-Control": "no-store",
      },
    });
  }

  if (format === "csv") {
    const payload = exportVocabToCsv(vocab);
    return new Response(payload, {
      status: 200,
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="fluency-studio-vocab-${dateStamp}.csv"`,
        "Cache-Control": "no-store",
      },
    });
  }

  if (format === "anki") {
    const payload = exportVocabToAnkiTsv(vocab);
    return new Response(payload, {
      status: 200,
      headers: {
        "Content-Type": "text/tab-separated-values; charset=utf-8",
        "Content-Disposition": `attachment; filename="fluency-studio-anki-${dateStamp}.tsv"`,
        "Cache-Control": "no-store",
      },
    });
  }

  return NextResponse.json(
    { error: "Unsupported format. Use format=json, csv, or anki." },
    { status: 400 },
  );
}
