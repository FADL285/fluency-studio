import { describe, expect, it } from "vitest";
import { BodyTooLargeError, readLimitedBody, readLimitedJson } from "@/lib/http/limited-body";

function streamed(bytes: number): Request {
  const chunk = new Uint8Array(1024);
  let sent = 0;
  const body = new ReadableStream<Uint8Array>({
    pull(controller) {
      if (sent >= bytes) return controller.close();
      sent += chunk.byteLength;
      controller.enqueue(chunk);
    },
  });
  return new Request("http://x/", { method: "POST", body, duplex: "half" } as RequestInit);
}

describe("readLimitedBody", () => {
  it("reads a body within the limit", async () => {
    const request = new Request("http://x/", { method: "POST", body: JSON.stringify({ a: 1 }) });
    await expect(readLimitedJson(request, 100)).resolves.toEqual({ a: 1 });
  });

  it("refuses by declared length without reading", async () => {
    const request = new Request("http://x/", {
      method: "POST",
      body: "x".repeat(10),
      headers: { "content-length": "5000" },
    });
    await expect(readLimitedBody(request, 100)).rejects.toBeInstanceOf(BodyTooLargeError);
  });

  it("stops a streamed body with no length once it passes the limit", async () => {
    await expect(readLimitedBody(streamed(50 * 1024), 8 * 1024)).rejects.toBeInstanceOf(BodyTooLargeError);
  });

  it("returns null for invalid JSON", async () => {
    const request = new Request("http://x/", { method: "POST", body: "{not json" });
    await expect(readLimitedJson(request, 100)).resolves.toBeNull();
  });
});

describe("save request limit", () => {
  it("fits the largest valid save, even with every character escaped", async () => {
    const { MAX_IMPORT_SAVE_BYTES, MAX_GRAMMAR_PER_SESSION } = await import("@/lib/courses/extract");
    const { MAX_WORDS_PER_PASTE } = await import("@/lib/courses/parse");
    const ar = (n: number) => "ع".repeat(n);
    const body = {
      title: ar(160),
      destination: { type: "course", courseId: "c".repeat(100), lessonId: "l".repeat(100) },
      sourceUrl: `https://example.com/${"a".repeat(1970)}`,
      words: Array.from({ length: MAX_WORDS_PER_PASTE }, () => ({
        term: ar(80), meaningAr: ar(200), exampleEn: ar(300), status: "saved", existingId: "i".repeat(100),
      })),
      grammar: Array.from({ length: MAX_GRAMMAR_PER_SESSION }, () => ({
        title: ar(160), explanationAr: ar(4000), examples: Array(6).fill(ar(300)), status: "saved", existingId: "i".repeat(100),
      })),
    };
    // JSON with every non-ASCII character escaped (\uXXXX), the largest encoding.
    const escaped = JSON.stringify(body).replace(/[^\x00-\x7f]/g, (c) => `\\u${c.charCodeAt(0).toString(16).padStart(4, "0")}`);
    expect(escaped.length).toBeLessThan(MAX_IMPORT_SAVE_BYTES);
    const request = new Request("http://x/", { method: "POST", body: escaped });
    await expect(readLimitedJson(request, MAX_IMPORT_SAVE_BYTES)).resolves.toMatchObject({ title: ar(160) });
  });
});
