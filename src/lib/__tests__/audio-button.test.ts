import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { expect, it } from "vitest";
import { AudioButton } from "@/components/interactive-text/audio-button";

// Server rendering has no `window`, so a leftover browser global throws here.
it("renders the pronunciation button on the server", () => {
  const html = renderToString(
    createElement(AudioButton, { text: "schedule", accent: "UK" }),
  );

  expect(html).toContain("Play UK pronunciation for schedule");
  expect(html).toContain('aria-pressed="false"');
});
