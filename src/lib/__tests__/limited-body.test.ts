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
