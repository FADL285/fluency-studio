import { describe, expect, it } from "vitest";
import {
  MAX_GRAMMAR_PER_SESSION,
  MAX_SLIDE_TEXT_CHARS,
  decodeHtmlEntities,
  htmlToText,
  isPrivateAddress,
  isPublicWebUrl,
  normalizeSessionPreview,
} from "@/lib/courses/extract";
import { MAX_WORDS_PER_PASTE } from "@/lib/courses/parse";

describe("isPublicWebUrl", () => {
  it("accepts public http(s) links from any site", () => {
    expect(isPublicWebUrl("https://level-8-fl-session-7-stu-g2fh2dl.gamma.site/")).toBe(true);
    expect(isPublicWebUrl("https://view.genially.com/69e4064cc8b0136f8604a3c9")).toBe(true);
    expect(isPublicWebUrl("https://www.perfect-english-grammar.com/first-conditional.html")).toBe(true);
    expect(isPublicWebUrl("http://example.org/worksheet.pdf")).toBe(true);
  });

  it("rejects local, private, credentialed, custom-port and non-web links", () => {
    for (const link of [
      "http://localhost:3000/",
      "http://127.0.0.1/",
      "http://169.254.169.254/latest/meta-data",
      "http://10.0.0.5/",
      "http://192.168.1.1/",
      "http://[::1]/",
      "http://router.local/",
      "http://intranet/",
      "https://user:pw@example.com/",
      "https://example.com:8443/",
      "ftp://example.com/file.pdf",
      "file:///etc/passwd",
      "not a url",
    ]) {
      expect(isPublicWebUrl(link), link).toBe(false);
    }
  });
});

describe("isPrivateAddress", () => {
  it("flags private, loopback, link-local and mapped addresses", () => {
    for (const ip of ["10.1.2.3", "172.20.0.1", "192.168.0.10", "127.0.0.1", "169.254.169.254", "100.64.0.1", "0.0.0.0", "::1", "fd00::1", "fe80::1", "::ffff:127.0.0.1"]) {
      expect(isPrivateAddress(ip), ip).toBe(true);
    }
    for (const ip of ["8.8.8.8", "104.16.0.1", "2606:4700::1111"]) {
      expect(isPrivateAddress(ip), ip).toBe(false);
    }
  });
});

describe("htmlToText", () => {
  it("keeps visible text by block and drops scripts and styles", () => {
    const html = `<html><head><title>Session 7 &amp; review</title><style>.a{}</style></head>
      <body><h1>Vocabulary</h1><p>worry&nbsp;about &ndash; to feel anxious</p>
      <script>var secret = "ignore me";</script><ul><li>look on the bright side</li></ul>
      ${"<p>padding text for a long enough deck</p>".repeat(10)}</body></html>`;
    const text = htmlToText(html);
    expect(text.startsWith("Session 7 & review\nVocabulary\nworry about – to feel anxious")).toBe(true);
    expect(text).toContain("look on the bright side");
    expect(text).not.toContain("ignore me");
    expect(text).not.toContain(".a{}");
  });

  it("falls back to sentence-like strings in script data when the page is empty", () => {
    const html = `<html><body><div id="app"></div><script>
      window.__DATA__ = {"id":"x1","text":"<p>I have just finished my report.</p>","url":"https://cdn.example.com/a.png","t":"She hasn't replied yet to the email."};
    </script></body></html>`;
    const text = htmlToText(html);
    expect(text).toContain("I have just finished my report.");
    expect(text).toContain("She hasn't replied yet to the email.");
    expect(text).not.toContain("cdn.example.com");
  });

  it("caps very long decks", () => {
    const html = `<p>${"word ".repeat(10_000)}</p>`;
    expect(htmlToText(html).length).toBe(MAX_SLIDE_TEXT_CHARS);
  });
});

describe("decodeHtmlEntities", () => {
  it("decodes named and numeric entities", () => {
    expect(decodeHtmlEntities("it&#39;s &#x2019; &quot;ok&quot; &unknown;")).toBe(`it's ’ "ok" &unknown;`);
  });
});

describe("normalizeSessionPreview", () => {
  it("cleans fields and drops empty or duplicate entries", () => {
    const preview = normalizeSessionPreview({
      sessionTitle: "  Life   experiences ",
      words: [
        { term: " worry about ", meaningAr: "يقلق من", exampleEn: "Don't worry about it." },
        { term: "Worry About", meaningAr: "duplicate" },
        { term: "", meaningAr: "no term" },
        "bad entry",
        { term: "1. carry on", meaningAr: 5 },
      ],
      grammar: [
        { title: "First conditional", explanationAr: "بنستخدمه لحاجة ممكن تحصل", examples: ["If it rains, I'll stay home.", "", 3] },
        { title: "No explanation", explanationAr: "" },
      ],
    });
    expect(preview).toEqual({
      isLessonMaterial: true,
      sessionTitle: "Life experiences",
      words: [
        { term: "worry about", meaningAr: "يقلق من", exampleEn: "Don't worry about it." },
        { term: "carry on", meaningAr: "", exampleEn: "" },
      ],
      grammar: [
        {
          title: "First conditional",
          explanationAr: "بنستخدمه لحاجة ممكن تحصل",
          examples: ["If it rains, I'll stay home."],
        },
      ],
    });
  });

  it("caps words and grammar and tolerates garbage", () => {
    const preview = normalizeSessionPreview({
      words: Array.from({ length: 60 }, (_, i) => ({ term: `word ${i}` })),
      grammar: Array.from({ length: 12 }, (_, i) => ({ title: `rule ${i}`, explanationAr: "شرح" })),
    });
    expect(preview.words).toHaveLength(MAX_WORDS_PER_PASTE);
    expect(preview.grammar).toHaveLength(MAX_GRAMMAR_PER_SESSION);
    expect(normalizeSessionPreview(null)).toEqual({
      isLessonMaterial: true,
      sessionTitle: "",
      words: [],
      grammar: [],
    });
  });

  it("drops everything when the AI says the source isn't a lesson", () => {
    expect(
      normalizeSessionPreview({ isLessonMaterial: false, words: [{ term: "checkout" }] }),
    ).toEqual({ isLessonMaterial: false, sessionTitle: "", words: [], grammar: [] });
  });
});

describe("normalizeSessionPreview pronunciation and level", () => {
  it("keeps the IPA and a real CEFR level, and drops anything else", () => {
    const { words } = normalizeSessionPreview({
      words: [
        { term: "bottleneck", ipa: " /ˈbɑːtəlnek/ ", cefrLevel: "B2" },
        { term: "deep dive", ipa: 5, cefrLevel: "advanced" },
      ],
    });
    expect(words[0]).toMatchObject({ ipa: "/ˈbɑːtəlnek/", cefrLevel: "B2" });
    expect(words[1]).not.toHaveProperty("ipa");
    expect(words[1]).not.toHaveProperty("cefrLevel");
  });
});

describe("normalizeSessionPreview term prefixes", () => {
  it("strips list markers but keeps digits that belong to the term", () => {
    const terms = normalizeSessionPreview({
      words: [{ term: "3D printing" }, { term: "24/7" }, { term: "2) give up" }, { term: "• carry on" }],
    }).words.map((w) => w.term);
    expect(terms).toEqual(["3D printing", "24/7", "give up", "carry on"]);
  });
});

describe("stripHiddenBlocks", () => {
  it("removes scripts, menus and comments but keeps the content", async () => {
    const { stripHiddenBlocks } = await import("@/lib/courses/extract");
    const out = stripHiddenBlocks("<p>Hi</p><!-- x --><nav>menu</nav><SCRIPT>bad()</script ><p>There</p>");
    expect(out).toContain("<p>Hi</p>");
    expect(out).toContain("<p>There</p>");
    expect(out).not.toMatch(/menu|bad|x -->/);
  });

  it("stays fast on many unclosed tags", async () => {
    const { htmlToText } = await import("@/lib/courses/extract");
    const page = `${"<nav>".repeat(200_000)}${"<!--".repeat(200_000)}<p>Lesson text</p>`;
    for (const opener of ["<title", "<p", "<"]) {
      const started2 = performance.now();
      htmlToText(opener.repeat(200_000));
      expect(performance.now() - started2, opener).toBeLessThan(500);
    }
    const scripts = "<script".repeat(200_000);
    const scriptStart = performance.now();
    htmlToText(scripts);
    expect(performance.now() - scriptStart).toBeLessThan(500);
    const started = performance.now();
    htmlToText(page);
    expect(performance.now() - started).toBeLessThan(500);
  });
});
