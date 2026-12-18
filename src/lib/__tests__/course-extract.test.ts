import { describe, expect, it } from "vitest";
import {
  MAX_GRAMMAR_PER_SESSION,
  MAX_SLIDE_TEXT_CHARS,
  decodeHtmlEntities,
  htmlToText,
  isAllowedPresentationUrl,
  normalizeSessionPreview,
} from "@/lib/courses/extract";
import { MAX_WORDS_PER_PASTE } from "@/lib/courses/parse";

describe("isAllowedPresentationUrl", () => {
  it("accepts Gamma and Genially links", () => {
    expect(isAllowedPresentationUrl("https://level-8-fl-session-7-stu-g2fh2dl.gamma.site/")).toBe(true);
    expect(isAllowedPresentationUrl("https://gamma.app/docs/abc")).toBe(true);
    expect(isAllowedPresentationUrl("https://view.genially.com/69e4064cc8b0136f8604a3c9")).toBe(true);
  });

  it("rejects other hosts, http, credentials, ports and look-alikes", () => {
    expect(isAllowedPresentationUrl("http://x.gamma.site/")).toBe(false);
    expect(isAllowedPresentationUrl("https://evil.com/?gamma.site")).toBe(false);
    expect(isAllowedPresentationUrl("https://gamma.site.evil.com/")).toBe(false);
    expect(isAllowedPresentationUrl("https://notgenially.com/")).toBe(false);
    expect(isAllowedPresentationUrl("https://user:pw@x.gamma.site/")).toBe(false);
    expect(isAllowedPresentationUrl("https://x.gamma.site:8443/")).toBe(false);
    expect(isAllowedPresentationUrl("not a url")).toBe(false);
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
    expect(normalizeSessionPreview(null)).toEqual({ sessionTitle: "", words: [], grammar: [] });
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
