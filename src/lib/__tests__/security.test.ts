import { describe, expect, it } from "vitest";
import { exportVocabToCsv } from "@/lib/export/serializers";
import { parseYouTubeUrl } from "@/lib/media/parsers";
import {
  assertSafePublicUrl,
  isPrivateOrReservedIp,
} from "@/lib/security/safe-fetch";
import type { VocabItemDto } from "@/lib/types/domain";

describe("Security boundaries & sanitization", () => {
  describe("isPrivateOrReservedIp", () => {
    it("flags loopback, RFC1918, metadata, CGNAT, and private IPv6 ranges", () => {
      const blocked = [
        "127.0.0.1",
        "10.0.0.1",
        "172.16.0.5",
        "172.31.255.254",
        "192.168.1.1",
        "169.254.169.254",
        "100.64.0.1",
        "0.0.0.0",
        "::1",
        "::",
        "::ffff:127.0.0.1",
        "::ffff:169.254.169.254",
        "fc00::1",
        "fd12:3456:789a::1",
        "fe80::1",
        "ff02::1",
        "",
      ];

      for (const ip of blocked) {
        expect(isPrivateOrReservedIp(ip), `Expected blocked: ${ip}`).toBe(true);
      }
    });

    it("permits standard public routable IP addresses", () => {
      const allowed = ["1.1.1.1", "8.8.8.8", "93.184.216.34", "2606:4700:4700::1111"];
      for (const ip of allowed) {
        expect(isPrivateOrReservedIp(ip), `Expected allowed: ${ip}`).toBe(false);
      }
    });
  });

  describe("assertSafePublicUrl", () => {
    it("rejects loopback, cloud metadata, private CIDRs, non-HTTP schemes, and embedded credentials", async () => {
      const unsafeUrls = [
        "http://localhost:3000/api/health",
        "http://127.0.0.1/admin",
        "http://[::1]/secret",
        "http://169.254.169.254/latest/meta-data/",
        "http://10.1.2.3/internal",
        "http://192.168.0.10/router",
        "http://metadata.google.internal/computeMetadata/v1/",
        "http://printer.local/status",
        "http://service.internal/metrics",
        "file:///etc/passwd",
        "javascript:alert(1)",
        "https://user:pass@93.184.216.34/resource",
        "not a valid url",
      ];

      for (const url of unsafeUrls) {
        await expect(
          assertSafePublicUrl(url),
          `Expected URL rejection: ${url}`,
        ).rejects.toThrow();
      }
    });

    it("accepts public HTTPS IP literals without requiring network access", async () => {
      const parsed = await assertSafePublicUrl("https://93.184.216.34/feed.xml");
      expect(parsed.hostname).toBe("93.184.216.34");
      expect(parsed.protocol).toBe("https:");
    });
  });

  describe("CSV formula neutralization in exportVocabToCsv", () => {
    it("prefixes dangerous spreadsheet leading characters while preserving numeric counts", () => {
      const items: VocabItemDto[] = [
        {
          id: "sec-csv-1",
          userId: "user-1",
          term: "=CMD('calc')",
          normalizedLemma: "cmd calc",
          type: "word",
          register: "work_safe",
          region: "US",
          ipa: "+/test/",
          primaryMeaningAr: "@hyperlink",
          allMeanings: [],
          nuanceAr: null,
          mnemonicAr: null,
          examples: [
            {
              sentenceEn: "-2+3+cmd",
              meaningAr: "\t=1+1",
              contextTag: "tech",
            },
          ],
          cefrLevel: "B2",
          tags: ["=tag"],
          sourceType: "manual",
          sourceUrl: null,
          sourceContexts: [],
          lookupStruggleCount: 4,
          createdAt: "2026-05-01T10:00:00.000Z",
          updatedAt: "2026-05-01T10:00:00.000Z",
        },
      ];

      const csv = exportVocabToCsv(items);
      const dataRow = csv.trim().split(/\r?\n/)[1] ?? "";

      expect(dataRow).toContain("'=CMD('calc')");
      expect(dataRow).toContain("'+/test/");
      expect(dataRow).toContain("'@hyperlink");
      expect(dataRow).toContain("'-2+3+cmd");
      expect(dataRow).toContain("'\t=1+1");
      expect(dataRow).toContain("'=tag");
      expect(dataRow).toContain(",4,");
    });
  });

  describe("parseYouTubeUrl", () => {
    it("accepts canonical YouTube URLs and rejects lookalike/non-YouTube hosts", () => {
      expect(parseYouTubeUrl("https://www.youtube.com/watch?v=dQw4w9WgXcQ")?.videoId).toBe(
        "dQw4w9WgXcQ",
      );
      expect(parseYouTubeUrl("https://youtu.be/dQw4w9WgXcQ")?.videoId).toBe(
        "dQw4w9WgXcQ",
      );
      expect(parseYouTubeUrl("https://evil.com/watch?v=dQw4w9WgXcQ")).toBeNull();
      expect(parseYouTubeUrl("https://youtube.com.attacker.io/watch?v=dQw4w9WgXcQ")).toBeNull();
      expect(parseYouTubeUrl("javascript:alert(1)")).toBeNull();
    });
  });
});
