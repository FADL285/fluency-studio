import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { Switch } from "@/components/ui/switch";
import { isSelfFsrsUpdateEvent } from "@/features/flashcards/fsrs-player";

it("identifies self-dispatched FSRS player update events without ignoring external updates", () => {
  expect(
    isSelfFsrsUpdateEvent(
      new CustomEvent("fluency:vocab-updated", { detail: { source: "fsrs-player" } }),
    ),
  ).toBe(true);
  expect(
    isSelfFsrsUpdateEvent(
      new CustomEvent("fluency:vocab-updated", { detail: { source: "quick-capture" } }),
    ),
  ).toBe(false);
  expect(isSelfFsrsUpdateEvent(new Event("fluency:vocab-updated"))).toBe(false);
});

it("renders Switch with a full hit-area checkbox input and pointer-events-none track", () => {
  const html = renderToStaticMarkup(
    <Switch checked aria-label="Toggle live transcript" onCheckedChange={() => {}} />,
  );
  expect(html).toContain('role="switch"');
  expect(html).toContain("size-full cursor-pointer opacity-0");
  expect(html).toContain("pointer-events-none");
});
